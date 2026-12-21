const API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY
const BASE = 'https://www.googleapis.com/youtube/v3'

async function yt(path, params) {
  if (!API_KEY) {
    throw new Error('Add VITE_YOUTUBE_API_KEY to your .env file to search YouTube.')
  }
  const qs = new URLSearchParams({ ...params, key: API_KEY })
  const res = await fetch(`${BASE}/${path}?${qs}`)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(body?.error?.message || `YouTube request failed (${res.status})`)
  }
  return body
}

// Search costs 100 quota units per call (free quota: 10,000/day).
export async function searchYouTube(query, max = 8) {
  const data = await yt('search', {
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true', // skip videos that refuse to play outside YouTube
    maxResults: String(max),
    q: query,
  })
  return (data.items || []).map((item) => ({
    videoId: item.id.videoId,
    title: decodeEntities(item.snippet.title),
    channel: decodeEntities(item.snippet.channelTitle),
    thumbnail:
      item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url,
  }))
}

// Video details cost 1 quota unit per call (up to 50 ids at once).
export async function getVideos(ids) {
  const unique = [...new Set(ids.filter(Boolean))]
  if (!unique.length) return []
  const data = await yt('videos', {
    part: 'snippet,contentDetails,status',
    id: unique.join(','),
  })
  return (data.items || []).map((item) => ({
    videoId: item.id,
    title: decodeEntities(item.snippet.title),
    channel: decodeEntities(item.snippet.channelTitle),
    thumbnail:
      item.snippet.thumbnails?.medium?.url || item.snippet.thumbnails?.default?.url,
    duration: parseDuration(item.contentDetails?.duration),
    embeddable: item.status?.embeddable !== false,
  }))
}

export function parseDuration(iso) {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || '')
  if (!m) return null
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)
}

export function formatTime(seconds) {
  if (seconds == null || isNaN(seconds)) return '–:––'
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function decodeEntities(str = '') {
  const el = document.createElement('textarea')
  el.innerHTML = str
  return el.value
}

// One-time YouTube IFrame API loader
let ytPromise = null
export function loadYouTubeIframeAPI() {
  if (ytPromise) return ytPromise
  ytPromise = new Promise((resolve) => {
    if (window.YT && window.YT.Player) return resolve(window.YT)
    const prev = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') prev()
      resolve(window.YT)
    }
    const tag = document.createElement('script')
    tag.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(tag)
  })
  return ytPromise
}
