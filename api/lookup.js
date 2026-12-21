// Runs on Vercel's server, not in the browser.
//
// GET /api/lookup?url=<song link>        -> the song's title, artist and cover, plus links on other services
// GET /api/lookup?title=...&artist=...   -> just the links on other services
//
// No API keys needed. Each service is read the simplest public way that works:
//   Spotify      its embed page (falls back to Spotify's oEmbed, which has the title only)
//   Apple Music  Apple's public iTunes lookup service
//   Deezer       Deezer's public API
//   Tidal        the song page's preview details
//   Qobuz        the song page's preview details, when Qobuz provides them

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const PREVIEW_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'

export default async function handler(req, res) {
  const { url, title, artist } = req.query
  try {
    let song = null
    if (typeof url === 'string' && url) {
      if (!/^https?:\/\//i.test(url)) return res.status(400).json({ error: 'invalid_url' })
      song = await readSong(url)
      if (!song?.title) return res.status(404).json({ error: 'not_found' })
    }
    const t = song?.title || (typeof title === 'string' ? title.trim() : '')
    const a = song?.artist || (typeof artist === 'string' ? artist.trim() : '')
    if (!t) return res.status(400).json({ error: 'missing_title' })

    const services = await findServices(t, a)
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800')
    return res.status(200).json({
      title: t,
      artist: a || null,
      thumbnail: song?.thumbnail || null,
      duration: song?.duration || null,
      services,
    })
  } catch {
    return res.status(502).json({ error: 'lookup_failed' })
  }
}

// ---------- Reading a pasted link ----------

async function readSong(raw) {
  let url = new URL(raw)
  let host = url.hostname.replace(/^(www|m)\./, '')

  // Short links (spotify.link, link.deezer.com, deezer.page.link) redirect to the real page
  if (['spotify.link', 'link.deezer.com', 'deezer.page.link'].includes(host)) {
    const r = await fetch(url, { headers: { 'User-Agent': BROWSER_UA }, redirect: 'follow' })
    url = new URL(r.url)
    host = url.hostname.replace(/^(www|m)\./, '')
  }

  const path = url.pathname

  if (host === 'open.spotify.com') {
    const id = path.match(/\/track\/([A-Za-z0-9]+)/)?.[1]
    return id ? readSpotify(id) : null
  }

  if (host === 'music.apple.com' || host === 'itunes.apple.com') {
    const id = url.searchParams.get('i') || (path.includes('/song/') ? path.match(/(\d+)\/?$/)?.[1] : null)
    const country = path.match(/^\/([a-z]{2})\//)?.[1] || 'us'
    return id ? readApple(id, country) : null
  }

  if (host === 'deezer.com') {
    const id = path.match(/\/track\/(\d+)/)?.[1]
    return id ? readDeezer(id) : null
  }

  if (host === 'tidal.com' || host === 'listen.tidal.com') {
    const id = path.match(/\/track\/(\d+)/)?.[1]
    return id ? readTidal(id) : null
  }

  if (host === 'open.qobuz.com' || host === 'play.qobuz.com') {
    const id = path.match(/\/track\/(\d+)/)?.[1]
    return id ? readQobuz(id) : null
  }

  return null
}

async function readSpotify(id) {
  try {
    const html = await getText(`https://open.spotify.com/embed/track/${id}`, BROWSER_UA)
    const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1]
    const entity = json && JSON.parse(json)?.props?.pageProps?.state?.data?.entity
    if (entity?.name) {
      const images = entity.visualIdentity?.image || []
      const image = images.find((i) => i.maxWidth >= 250) || images[images.length - 1]
      return {
        title: entity.name,
        artist: (entity.artists || []).map((a) => a.name).join(', ') || null,
        thumbnail: image?.url || null,
        duration: entity.duration ? Math.round(entity.duration / 1000) : null,
      }
    }
  } catch {
    // fall through to oEmbed
  }
  // Spotify's official oEmbed: dependable, but has no artist
  const r = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${id}`)}`
  )
  if (!r.ok) return null
  const o = await r.json()
  return o.title ? { title: o.title, artist: null, thumbnail: o.thumbnail_url || null } : null
}

async function readApple(id, country) {
  const r = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=${country}`)
  if (!r.ok) return null
  const t = (await r.json()).results?.[0]
  if (!t?.trackName) return null
  return {
    title: t.trackName,
    artist: t.artistName || null,
    thumbnail: t.artworkUrl100 ? t.artworkUrl100.replace('100x100', '300x300') : null,
    duration: t.trackTimeMillis ? Math.round(t.trackTimeMillis / 1000) : null,
  }
}

async function readDeezer(id) {
  const r = await fetch(`https://api.deezer.com/track/${id}`)
  if (!r.ok) return null
  const t = await r.json()
  if (!t?.title || t.error) return null
  return {
    title: t.title,
    artist: t.artist?.name || null,
    thumbnail: t.album?.cover_medium || null,
    duration: t.duration || null,
  }
}

// Tidal pages are titled "Song by Artist on TIDAL", with og:title "Artist - Song".
async function readTidal(id) {
  const html = await getText(`https://tidal.com/track/${id}`, BROWSER_UA)
  const pageTitle = (tagText(html, 'title') || '').replace(/\s+on TIDAL$/i, '')
  const og = meta(html, 'og:title') || ''
  if (!pageTitle || /not found/i.test(pageTitle)) return null
  const split = splitBy(pageTitle, (song, artist) => og === `${artist} - ${song}`)
  return split && { ...split, thumbnail: meta(html, 'og:image') }
}

// Qobuz's song pages are built in the browser. Link-preview services sometimes get
// the details; if not, the app asks for the title and artist instead.
async function readQobuz(id) {
  const html = await getText(`https://open.qobuz.com/track/${id}`, PREVIEW_UA)
  const text = meta(html, 'og:title') || tagText(html, 'title') || ''
  const cleaned = text
    .replace(/^Listen to (the (album|track|song) )?/i, '')
    .replace(/\s+(on|\|)\s+Qobuz.*$/i, '')
    .trim()
  if (!cleaned || /^open qobuz$/i.test(cleaned)) return null
  const split = splitBy(cleaned)
  return split && { ...split, thumbnail: meta(html, 'og:image') }
}

// ---------- Finding the song on other services ----------

async function findServices(title, artist) {
  const query = cleanForSearch(`${artist || ''} ${title}`)
  const [appleMusic, deezer] = await Promise.all([
    findOnApple(query, artist).catch(() => null),
    findOnDeezer(title, artist).catch(() => null),
  ])
  const services = {}
  if (appleMusic) services.appleMusic = appleMusic
  if (deezer) services.deezer = deezer
  return services
}

async function findOnApple(query, artist) {
  const r = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=5&country=US`
  )
  if (!r.ok) return null
  const results = (await r.json()).results || []
  const best = results.find((t) => sameArtist(t.artistName, artist)) || results[0]
  return best?.trackViewUrl ? best.trackViewUrl.replace(/[?&]uo=\d+/, '') : null
}

async function findOnDeezer(title, artist) {
  const strict = artist ? `artist:"${artist}" track:"${cleanForSearch(title)}"` : cleanForSearch(title)
  for (const q of [strict, cleanForSearch(`${artist || ''} ${title}`)]) {
    const r = await fetch(`https://api.deezer.com/search?limit=1&q=${encodeURIComponent(q)}`)
    if (!r.ok) continue
    const hit = (await r.json()).data?.[0]
    if (hit?.link) return hit.link
  }
  return null
}

// ---------- Helpers ----------

async function getText(url, ua) {
  const r = await fetch(url, { headers: { 'User-Agent': ua, 'Accept-Language': 'en-US,en' } })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.text()
}

function meta(html, property) {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    'i'
  )
  const m = html.match(re)
  return m ? decode(m[1] ?? m[2]) : null
}

function tagText(html, tag) {
  const m = html.match(new RegExp(`<${tag}[^>]*>([^<]*)</${tag}>`, 'i'))
  return m ? decode(m[1].trim()) : null
}

// Splits "Song by Artist". Song titles can contain " by ", so try each split point,
// preferring one the caller confirms, else the last one.
function splitBy(text, confirm) {
  const points = []
  let i = text.indexOf(' by ')
  while (i !== -1) {
    points.push(i)
    i = text.indexOf(' by ', i + 1)
  }
  if (!points.length) return null
  const candidates = points.map((p) => ({ title: text.slice(0, p).trim(), artist: text.slice(p + 4).trim() }))
  return (confirm && candidates.find((c) => confirm(c.title, c.artist))) || candidates[candidates.length - 1]
}

function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

// "Dreams - 2004 Remaster" / "Dreams (Remastered 2018)" -> "Dreams"
function cleanForSearch(s) {
  return s
    .replace(/\s*[-–]\s*\d{4}\s*remaster(ed)?.*$/i, '')
    .replace(/\s*[([][^)\]]*remaster[^)\]]*[)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function sameArtist(a, b) {
  if (!a || !b) return false
  const n = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  return n(a).includes(n(b)) || n(b).includes(n(a))
}
