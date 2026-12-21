import { useEffect, useRef, useState } from 'react'
import { findYouTubeMatches } from '../lib/resolve'
import { getVideos, formatTime } from '../lib/youtube'

// Lets someone pick which YouTube upload plays for a song.
export default function SwapPicker({ title, artist, currentVideoId, onPick, onClose }) {
  const [query, setQuery] = useState({ title, artist })
  const [options, setOptions] = useState(null)
  const [error, setError] = useState(null)
  const [picked, setPicked] = useState(currentVideoId)
  const dialogRef = useRef(null)

  async function load(t, a) {
    setOptions(null)
    setError(null)
    try {
      const matches = await findYouTubeMatches(t, a)
      const details = await getVideos(matches.map((m) => m.videoId)).catch(() => [])
      const durations = Object.fromEntries(details.map((d) => [d.videoId, d.duration]))
      setOptions(matches.map((m) => ({ ...m, duration: durations[m.videoId] })))
    } catch (err) {
      setError(err.message)
      setOptions([])
    }
  }

  useEffect(() => {
    load(title, artist)
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal()
  }, [])

  const choice = options?.find((o) => o.videoId === picked)

  return (
    <dialog ref={dialogRef} className="swap" onClose={onClose} onCancel={onClose}>
      <div className="swap-head">
        <h3>Pick the version to play for “{title}”</h3>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          load(query.title, query.artist)
        }}
      >
        <input aria-label="Song title" value={query.title} onChange={(e) => setQuery({ ...query, title: e.target.value })} />
        <input aria-label="Artist" value={query.artist} onChange={(e) => setQuery({ ...query, artist: e.target.value })} />
        <button className="btn" type="submit">Search again</button>
      </form>

      {options === null && <div className="muted">Looking for versions…</div>}
      {error && <div className="error-text">{error}</div>}
      {options && !options.length && !error && <div className="muted">No versions found. Try different words.</div>}

      <div className="options" role="radiogroup">
        {options?.map((o) => (
          <label key={o.videoId} className={`option ${picked === o.videoId ? 'on' : ''}`}>
            <input type="radio" name="version" checked={picked === o.videoId} onChange={() => setPicked(o.videoId)} />
            <img src={o.thumbnail} alt="" />
            <span className="option-meta">
              <span className="strong ellipsis">{o.title}</span>
              <span className="muted small">
                {o.channel}
                {o.duration ? ` · ${formatTime(o.duration)}` : ''}
              </span>
            </span>
            <a
              href={`https://www.youtube.com/watch?v=${o.videoId}`}
              target="_blank"
              rel="noreferrer"
              className="small"
              onClick={(e) => e.stopPropagation()}
            >
              Preview
            </a>
          </label>
        ))}
      </div>

      <div className="swap-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!choice} onClick={() => onPick(choice)}>
          Use this version
        </button>
      </div>
    </dialog>
  )
}
