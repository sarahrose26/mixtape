// Runs on Vercel's server, not in the browser.
// Odesli (song.link) refuses requests made directly from web pages,
// so the app asks this function to look a link up on its behalf.

export default async function handler(req, res) {
  const url = typeof req.query.url === 'string' ? req.query.url : ''
  if (!/^https?:\/\//i.test(url)) {
    return res.status(400).json({ error: 'Missing or invalid url' })
  }

  const qs = new URLSearchParams({ url, userCountry: 'US' })
  const key = process.env.ODESLI_KEY || process.env.VITE_ODESLI_KEY
  if (key) qs.set('key', key)

  try {
    const upstream = await fetch(`https://api.song.link/v1-alpha.1/links?${qs}`)
    const body = await upstream.text()
    // Song links don't change, so let Vercel reuse answers for a day
    if (upstream.ok) res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800')
    res.status(upstream.status)
    res.setHeader('Content-Type', 'application/json')
    return res.send(body)
  } catch {
    return res.status(502).json({ error: 'Could not reach song.link' })
  }
}
