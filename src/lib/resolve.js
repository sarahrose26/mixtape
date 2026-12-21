// Turns a pasted link (or a typed title + artist) into a YouTube video the player can play.
import { parseLink, lookupLink, lookupServicesByName, songFromVideo } from './links'
import { searchYouTube, getVideos } from './youtube'

// Ranks YouTube search results so the studio version beats covers, live cuts and lyric videos.
const PENALTIES = [
  [/\bkaraoke\b/i, -6],
  [/\b(cover|tribute)\b/i, -4],
  [/\b(sped up|slowed|nightcore|8d audio|reverb)\b/i, -4],
  [/\blive\b/i, -3],
  [/\b(remix|edit|mashup)\b/i, -2],
  [/\b(reaction|tutorial|lesson|instrumental)\b/i, -2],
]

// A score this high means an official upload of the right song, so no "check it" flag.
const CONFIDENT = 7

const squash = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export function scoreCandidate(candidate, title = '', artist = '') {
  const t = candidate.title.toLowerCase()
  const ch = candidate.channel.toLowerCase()
  const wanted = `${title} ${artist}`.toLowerCase()
  const firstArtist = squash(artist.split(/,|&| feat\.?| ft\.?/i)[0])
  let score = 0
  if (ch.endsWith(' - topic')) score += 4 // YouTube's auto-generated "official audio" channels
  if (firstArtist && squash(ch).includes(firstArtist)) score += 3 // e.g. "Fleetwood Mac - Topic", "FleetwoodMacVEVO"
  if (/official audio/.test(t)) score += 2
  else if (/official (music )?video/.test(t)) score += 1
  if (title && squash(t).includes(squash(cleanTitle(title)))) score += 2
  for (const [re, penalty] of PENALTIES) {
    // Don't penalize "live" if the song is actually called something "Live"
    if (re.test(t) && !re.test(wanted)) score += penalty
  }
  return score
}

// "Dreams - 2004 Remaster" -> "Dreams", so searches and comparisons aren't thrown off
function cleanTitle(title) {
  return title
    .replace(/\s*[-–]\s*\d{4}\s*remaster(ed)?.*$/i, '')
    .replace(/\s*[([][^)\]]*remaster[^)\]]*[)\]]/gi, '')
    .trim()
}

export async function findYouTubeMatches(title, artist) {
  const query = `${artist || ''} ${cleanTitle(title)}`.trim()
  const results = await searchYouTube(query, 8)
  return results
    .map((r) => ({ ...r, score: scoreCandidate(r, title, artist || '') }))
    .sort((a, b) => b.score - a.score)
}

function draftFrom({ title, artist, thumbnail, match, source, services, needsCheck }) {
  return {
    videoId: match.videoId,
    title: title || match.title,
    artist: artist || match.channel,
    thumbnail: thumbnail || match.thumbnail,
    matchTitle: match.title,
    sourceService: source?.service || null,
    sourceUrl: source?.url || null,
    services: services || {},
    needsCheck,
  }
}

// Result shapes:
//   { status: 'preview', draft }
//   { status: 'needsDetails', source, reason }
//   { status: 'error', message }
export async function resolvePastedLink(raw) {
  const source = parseLink(raw)
  if (source.error) return { status: 'error', message: source.error }

  // A YouTube link already names the video to play.
  if (source.videoId) {
    const [video] = await getVideos([source.videoId])
    if (!video) return { status: 'error', message: "That YouTube video couldn't be found. It may be private or removed." }
    const song = songFromVideo(video.title, video.channel)
    const services = { youtube: `https://www.youtube.com/watch?v=${video.videoId}` }
    if (video.embeddable) {
      return {
        status: 'preview',
        draft: {
          ...draftFrom({ ...song, match: video, source, services, needsCheck: false }),
          lookUpOtherServices: true,
        },
      }
    }
    // The uploader blocked playback on other sites, so look for another upload.
    return matchBySearch(song.title, song.artist, source, services, null)
  }

  const info = await lookupLink(source.url)
  if (info?.title) {
    return matchBySearch(info.title, info.artist || '', source, info.services, info.thumbnail)
  }

  const name = source.service === 'qobuz' ? 'Qobuz links' : 'That link'
  return {
    status: 'needsDetails',
    source,
    reason: `${name} couldn't be read automatically. Type the song and artist and we'll find it.`,
  }
}

export async function resolveFromDetails(source, title, artist) {
  const [result, services] = await Promise.all([
    matchBySearch(title, artist, source, {}, null),
    lookupServicesByName(title, artist).catch(() => ({})),
  ])
  if (result.status === 'preview') result.draft.services = services
  return result
}

async function matchBySearch(title, artist, source, services, thumbnail) {
  const candidates = await findYouTubeMatches(title, artist)
  if (!candidates.length) {
    return {
      status: 'error',
      message: `No YouTube results for “${title}”. Check the spelling, or switch to Search YouTube.`,
    }
  }
  const best = candidates[0]
  return {
    status: 'preview',
    draft: draftFrom({
      title,
      artist,
      thumbnail,
      match: best,
      source,
      services,
      needsCheck: best.score < CONFIDENT,
    }),
  }
}
