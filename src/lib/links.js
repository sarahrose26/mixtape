// Reading pasted links and finding the same song on other services.
// Song details come from our own server function, api/lookup.js.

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

// Asks our server function (api/lookup.js) to read a song link.
// Returns { title, artist, thumbnail, duration, services } or null if the link couldn't be read.
export async function lookupLink(url) {
  return callLookup({ url })
}

// Finds the song's links on other services from its title and artist.
export async function lookupServicesByName(title, artist) {
  const result = await callLookup({ title, artist: artist || '' })
  return result?.services || {}
}

async function callLookup(params) {
  try {
    const res = await fetch(`/api/lookup?${new URLSearchParams(params)}`)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

// Turns a YouTube video title like "Fleetwood Mac - Dreams (Official Audio)" into a title and artist.
export function songFromVideo(videoTitle, channel = '') {
  const cleaned = videoTitle
    .replace(/\s*[([][^)\]]*(official|audio|video|lyric|visualizer|hd|4k|remaster)[^)\]]*[)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  const dash = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  if (dash) return { artist: dash[1].trim(), title: dash[2].trim() }
  return { title: cleaned, artist: channel.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim() }
}

// Search pages, used when we don't have the exact song link for a service.
const SEARCH_URLS = {
  spotify: (q) => `https://open.spotify.com/search/${encodeURIComponent(q)}`,
  appleMusic: (q) => `https://music.apple.com/us/search?term=${encodeURIComponent(q)}`,
  tidal: (q) => `https://listen.tidal.com/search?q=${encodeURIComponent(q)}`,
  deezer: (q) => `https://www.deezer.com/search/${encodeURIComponent(q)}`,
  qobuz: (q) => `https://play.qobuz.com/search?q=${encodeURIComponent(q)}`,
}

export function qobuzSearchUrl(title, artist) {
  return SEARCH_URLS.qobuz(`${title} ${artist || ''}`.trim())
}

// The "Open in …" chips for a saved track: the exact song where we know it,
// otherwise a search for it in that service.
export function openInLinks(track) {
  const services = track.services || {}
  const query = `${track.title} ${track.artist || track.channel || ''}`.trim()
  return ['spotify', 'appleMusic', 'tidal', 'deezer', 'qobuz'].map((key) => {
    const exact = track.source_service === key ? track.source_url : services[key]
    return { key, label: SERVICE_NAMES[key], href: exact || SEARCH_URLS[key](query), exact: Boolean(exact) }
  })
}
