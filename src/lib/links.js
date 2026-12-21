// Reading pasted links and finding the same song on other services.
// Cross-service lookups use Odesli (song.link): free, ~10 lookups/min without a key.

const ODESLI_KEY = import.meta.env.VITE_ODESLI_KEY

export const SERVICE_NAMES = {
  spotify: 'Spotify',
  appleMusic: 'Apple Music',
  youtube: 'YouTube',
  youtubeMusic: 'YouTube Music',
  tidal: 'Tidal',
  deezer: 'Deezer',
  qobuz: 'Qobuz',
  amazonMusic: 'Amazon Music',
  soundcloud: 'SoundCloud',
}

const KIND_WORDS = {
  album: 'an album',
  playlist: 'a playlist',
  artist: 'an artist',
  podcast: 'a podcast',
}

// Works out which service a link is from and whether it points at a single song.
export function parseLink(raw) {
  let url
  try {
    url = new URL(raw.trim())
  } catch {
    return { error: "That doesn't look like a link. Paste the full address, starting with https://" }
  }
  const host = url.hostname.replace(/^(www|m)\./, '')
  const path = url.pathname
  const base = { url: url.toString() }

  if (host === 'open.spotify.com' || host === 'spotify.link') {
    if (/\/track\//.test(path) || host === 'spotify.link') return { ...base, service: 'spotify', kind: 'song' }
    return kindError(path, { album: /\/album\//, playlist: /\/playlist\//, artist: /\/artist\//, podcast: /\/(show|episode)\// })
  }

  if (host === 'music.apple.com') {
    if (/\/song\//.test(path) || (/\/album\//.test(path) && url.searchParams.get('i'))) {
      return { ...base, service: 'appleMusic', kind: 'song' }
    }
    return kindError(path, { album: /\/album\//, playlist: /\/playlist\//, artist: /\/artist\// })
  }

  if (['youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
    const service = host === 'music.youtube.com' ? 'youtubeMusic' : 'youtube'
    let videoId = null
    if (host === 'youtu.be') videoId = path.slice(1).split('/')[0]
    else if (path.startsWith('/shorts/')) videoId = path.split('/')[2]
    else videoId = url.searchParams.get('v')
    if (videoId) return { ...base, service, kind: 'song', videoId }
    if (url.searchParams.get('list')) return { error: messageFor('playlist') }
    return { error: messageFor('other') }
  }

  if (host === 'tidal.com' || host === 'listen.tidal.com') {
    if (/\/track\//.test(path)) return { ...base, service: 'tidal', kind: 'song' }
    return kindError(path, { album: /\/album\//, playlist: /\/playlist\//, artist: /\/artist\// })
  }

  if (host === 'deezer.com' || host === 'link.deezer.com' || host === 'deezer.page.link') {
    if (/\/track\//.test(path) || host !== 'deezer.com') return { ...base, service: 'deezer', kind: 'song' }
    return kindError(path, { album: /\/album\//, playlist: /\/playlist\//, artist: /\/artist\// })
  }

  if (host === 'open.qobuz.com' || host === 'play.qobuz.com' || host === 'qobuz.com') {
    if (/\/track\//.test(path)) return { ...base, service: 'qobuz', kind: 'song' }
    return kindError(path, { album: /\/album\//, playlist: /\/playlist\//, artist: /\/(artist|interpreter)\// })
  }

  if (host.endsWith('music.amazon.com') || host === 'soundcloud.com') {
    return { ...base, service: host === 'soundcloud.com' ? 'soundcloud' : 'amazonMusic', kind: 'song' }
  }

  return {
    error: `Links from ${host} can't be read. Paste a link from Spotify, Apple Music, YouTube, Tidal, Deezer or Qobuz, or search YouTube instead.`,
  }
}

function kindError(path, patterns) {
  for (const [kind, re] of Object.entries(patterns)) {
    if (re.test(path)) return { error: messageFor(kind) }
  }
  return { error: messageFor('other') }
}

function messageFor(kind) {
  if (kind === 'other') {
    return "That link doesn't point to a single song. Paste a link to one song, or switch to Search YouTube."
  }
  return `That's ${KIND_WORDS[kind]} link. Paste a link to a single song, or switch to Search YouTube.`
}

// Asks Odesli for the song's details and its links on other services.
// Returns null when Odesli doesn't know the link or can't be reached.
export async function lookupOnOdesli(url) {
  const qs = new URLSearchParams({ url, userCountry: 'US' })
  if (ODESLI_KEY) qs.set('key', ODESLI_KEY)
  let res
  try {
    res = await fetch(`https://api.song.link/v1-alpha.1/links?${qs}`)
  } catch {
    return null
  }
  if (res.status === 429) {
    const err = new Error('Too many lookups in a row. Wait a minute, then paste the link again.')
    err.rateLimited = true
    throw err
  }
  if (!res.ok) return null
  const data = await res.json().catch(() => null)
  if (!data) return null

  const entity = data.entitiesByUniqueId?.[data.entityUniqueId] || {}
  const by = data.linksByPlatform || {}
  const ytEntity = by.youtube?.entityUniqueId || by.youtubeMusic?.entityUniqueId
  const services = {}
  for (const key of ['spotify', 'appleMusic', 'tidal', 'deezer', 'youtube', 'amazonMusic']) {
    if (by[key]?.url) services[key] = by[key].url
  }
  return {
    title: entity.title || null,
    artist: entity.artistName || null,
    thumbnail: entity.thumbnailUrl || null,
    youtubeId: ytEntity ? ytEntity.split('::')[1] : null,
    services,
  }
}

// Odesli doesn't cover Qobuz, so the chip opens a Qobuz search for the song.
export function qobuzSearchUrl(title, artist) {
  const q = encodeURIComponent(`${title} ${artist || ''}`.trim())
  return `https://play.qobuz.com/search?q=${q}`
}

// The "Open in …" chips for a saved track, in a fixed order.
export function openInLinks(track) {
  const links = []
  const services = track.services || {}
  for (const key of ['spotify', 'appleMusic', 'tidal', 'deezer']) {
    const href = services[key] || (track.source_service === key ? track.source_url : null)
    if (href) links.push({ key, label: SERVICE_NAMES[key], href })
  }
  links.push({
    key: 'qobuz',
    label: 'Qobuz',
    href:
      track.source_service === 'qobuz' && track.source_url
        ? track.source_url
        : qobuzSearchUrl(track.title, track.artist || track.channel),
  })
  return links
}
