// Runs on Vercel's server for every visit to the site's main address ("/" and "/?p=...").
//
// Messaging apps build link previews by reading the page's tags without running the app,
// so this function writes the playlist's name, first songs and who added them into the page
// before sending it. The page itself is the app's normal build (dist/app.html).

const SITE_TITLE = 'Mixtape'
const SITE_DESCRIPTION =
  'Shared playlists for friends on different streaming services. Add songs from Spotify, Apple Music, YouTube, Tidal or Qobuz and play them all in one place.'
const PLAYLIST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host
  const origin = `https://${host}`

  let html
  try {
    const page = await fetch(`${origin}/app.html`)
    if (!page.ok) throw new Error(`HTTP ${page.status}`)
    html = await page.text()
  } catch {
    return res.status(502).send('Mixtape had trouble loading. Refresh the page to try again.')
  }

  let title = SITE_TITLE
  let description = SITE_DESCRIPTION
  let url = `${origin}/`

  const id = typeof req.query.p === 'string' ? req.query.p : ''
  if (PLAYLIST_ID.test(id)) {
    url = `${origin}/?p=${id}`
    const playlist = await loadPlaylist(id).catch(() => null)
    if (playlist) {
      title = `${playlist.name} · Mixtape`
      description = describe(playlist)
    }
  }

  const image = `${origin}/og.png`
  const tags = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'Mixtape'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', image],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', 'Mixtape: one playlist for friends on any streaming service'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
  ].map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escape(value)}" />`)

  html = html
    .replace(/<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${escape(description)}" />`)
    .replace(/<meta name="mixtape-preview"[^>]*>/, tags.join('\n    '))

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  // Previews can lag a few minutes behind new songs; Vercel clears this on every deploy
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600')
  return res.status(200).send(html)
}

async function loadPlaylist(id) {
  const base = (process.env.VITE_SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '')
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!base || !key) return null
  const qs = new URLSearchParams({ id: `eq.${id}`, select: 'name,tracks(title,artist,added_by,position)' })
  const r = await fetch(`${base}/rest/v1/playlists?${qs}`, { headers: { apikey: key } })
  if (!r.ok) return null
  const [playlist] = await r.json()
  return playlist || null
}

// "5 songs: Dreams by Fleetwood Mac, Maps by Yeah Yeah Yeahs, Teardrop by Massive Attack and more. Added by Sarah and Sam."
function describe(playlist) {
  const tracks = [...(playlist.tracks || [])].sort((a, b) => a.position - b.position)
  if (!tracks.length) return 'An empty playlist, ready for songs from Spotify, Apple Music, YouTube, Tidal or Qobuz.'

  const list = (items) => new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(items)
  const songs = tracks.slice(0, 3).map((t) => (t.artist ? `${t.title} by ${t.artist}` : t.title))
  if (tracks.length > 3) songs.push('more')
  const count = `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`
  let text = `${count}: ${list(songs)}.`

  const people = [...new Set(tracks.map((t) => t.added_by).filter(Boolean))]
  if (people.length) text += ` Added by ${list(people.slice(0, 3))}${people.length > 3 ? ' and others' : ''}.`

  return text.length > 280 ? `${text.slice(0, 277).trimEnd()}…` : text
}

function escape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
