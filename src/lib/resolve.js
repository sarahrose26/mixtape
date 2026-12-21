// Turns a pasted link (or a typed title + artist) into a YouTube video the player can play.
import { parseLink, lookupOnOdesli } from './links'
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

export function scoreCandidate(candidate, title = '', artist = '') {
  const t = candidate.title.toLowerCase()
  const ch = candidate.channel.toLowerCase()
  const wanted = `${title} ${artist}`.toLowerCase()
  let score = 0
  if (ch.endsWith(' - topic')) score += 4 // YouTube's auto-generated "official audio" channels
  if (artist && ch.includes(artist.toLowerCase())) score += 3
  if (/official audio/.test(t)) score += 2
  else if (/official (music )?video/.test(t)) score += 1
  if (title && t.includes(title.toLowerCase())) score += 2
  for (const [re, penalty] of PENALTIES) {
    // Don't penalize "live" if the song is actually called something "Live"
    if (re.test(t) && !re.test(wanted)) score += penalty
  }
  return score
}

export async function findYouTubeMatches(title, artist) {
  const query = `${artist || ''} ${title}`.trim()
  const results = await searchYouTube(query, 8)
  return results
    .map((r) => ({ ...r, score: scoreCandidate(r, title, artist) }))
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

  if (source.service === 'qobuz') {
    return {
      status: 'needsDetails',
      source,
      reason: "Qobuz links can't be read automatically. Type the song and artist and we'll find it.",
    }
  }

  let info = null
  try {
    info = await lookupOnOdesli(source.url)
  } catch (err) {
    return { status: 'error', message: err.message }
  }

  // A YouTube link already names the video to play.
  if (source.videoId) {
    const [video] = await getVideos([source.videoId])
    if (!video) return { status: 'error', message: "That YouTube video couldn't be found. It may be private or removed." }
    const services = { ...(info?.services || {}), youtube: `https://www.youtube.com/watch?v=${video.videoId}` }
    if (video.embeddable) {
      return {
        status: 'preview',
        draft: draftFrom({
          title: info?.title || video.title,
          artist: info?.artist || video.channel,
          thumbnail: info?.thumbnail,
          match: video,
          source,
          services,
          needsCheck: false,
        }),
      }
    }
    // The uploader blocked playback on other sites, so look for another upload.
    return matchBySearch(info?.title || video.title, info?.artist || '', source, services, info?.thumbnail)
  }

  if (info?.title && info.youtubeId) {
    return {
      status: 'preview',
      draft: draftFrom({
        title: info.title,
        artist: info.artist,
        thumbnail: info.thumbnail,
        match: {
          videoId: info.youtubeId,
          title: `${info.artist} – ${info.title}`,
          channel: info.artist,
          thumbnail: `https://i.ytimg.com/vi/${info.youtubeId}/mqdefault.jpg`,
        },
        source,
        services: info.services,
        needsCheck: false,
      }),
    }
  }

  if (info?.title) {
    return matchBySearch(info.title, info.artist, source, info.services, info.thumbnail)
  }

  return {
    status: 'needsDetails',
    source,
    reason: "That link couldn't be read automatically. Type the song and artist and we'll find it.",
  }
}

export async function resolveFromDetails(source, title, artist) {
  return matchBySearch(title, artist, source, {}, null)
}

async function matchBySearch(title, artist, source, services, thumbnail) {
  const candidates = await findYouTubeMatches(title, artist)
  if (!candidates.length) {
    return {
      status: 'error',
      message: `No YouTube results for “${title}”. Check the spelling, or switch to Search YouTube.`,
    }
  }
  return {
    status: 'preview',
    draft: draftFrom({ title, artist, thumbnail, match: candidates[0], source, services, needsCheck: true }),
  }
}
