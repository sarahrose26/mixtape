import { useState } from 'react'
import { resolvePastedLink, resolveFromDetails } from '../lib/resolve'
import { searchYouTube } from '../lib/youtube'
import { SERVICE_NAMES, songFromVideo } from '../lib/links'
import SwapPicker from './SwapPicker'

export default function AddSong({ onAdd }) {
  const [tab, setTab] = useState('paste')
  return (
    <div className="panel add-song">
      <div className="add-head">
        <h2>Add a song</h2>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'paste'} className={tab === 'paste' ? 'on' : ''} onClick={() => setTab('paste')}>
            Paste a link
          </button>
          <button role="tab" aria-selected={tab === 'search'} className={tab === 'search' ? 'on' : ''} onClick={() => setTab('search')}>
            Search YouTube
          </button>
        </div>
      </div>
      {tab === 'paste' ? (
        <PasteLink onAdd={onAdd} onSwitchToSearch={() => setTab('search')} />
      ) : (
        <SearchYouTube onAdd={onAdd} />
      )}
    </div>
  )
}

function PasteLink({ onAdd, onSwitchToSearch }) {
  const [link, setLink] = useState('')
  const [state, setState] = useState({ status: 'idle' })
  const [details, setDetails] = useState({ title: '', artist: '' })
  const [swapping, setSwapping] = useState(false)
  const [adding, setAdding] = useState(false)

  async function lookUp(value) {
    if (!value.trim()) return setState({ status: 'idle' })
    setState({ status: 'loading' })
    try {
      const result = await resolvePastedLink(value)
      setState(result)
      if (result.status === 'needsDetails') setDetails({ title: '', artist: '' })
    } catch (err) {
      setState({ status: 'error', message: err.message })
    }
  }

  async function findFromDetails() {
    if (!details.title.trim()) return
    const source = state.source
    setState({ status: 'loading', source })
    try {
      const result = await resolveFromDetails(source, details.title.trim(), details.artist.trim())
      setState(result.status === 'error' ? { ...result, source, keepDetails: true } : result)
    } catch (err) {
      setState({ status: 'error', message: err.message, source, keepDetails: true })
    }
  }

  async function add() {
    setAdding(true)
    const ok = await onAdd(state.draft)
    setAdding(false)
    if (ok) {
      setLink('')
      setState({ status: 'idle' })
    }
  }

  const draft = state.draft
  const showDetails = state.status === 'needsDetails' || state.keepDetails

  return (
    <div className="paste">
      <label className="field">
        Song link from any service
        <input
          value={link}
          placeholder="https://open.spotify.com/track/…"
          className={state.status === 'error' && !state.keepDetails ? 'invalid' : ''}
          onChange={(e) => setLink(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text')
            setTimeout(() => lookUp(pasted), 0)
          }}
          onKeyDown={(e) => e.key === 'Enter' && lookUp(link)}
        />
      </label>
      <div className="hint">Spotify · Apple Music · YouTube · Tidal · Deezer · Qobuz</div>

      {state.status === 'loading' && <div className="muted">Finding that song…</div>}

      {state.status === 'error' && (
        <div className="error-block">
          <div className="error-text">{state.message}</div>
          {!state.keepDetails && (
            <button className="btn" onClick={onSwitchToSearch}>
              Search YouTube instead
            </button>
          )}
        </div>
      )}

      {showDetails && (
        <div className="details">
          {state.reason && <div className="muted">{state.reason}</div>}
          <div className="two-col">
            <label className="field">
              Song title
              <input value={details.title} onChange={(e) => setDetails({ ...details, title: e.target.value })} />
            </label>
            <label className="field">
              Artist
              <input
                value={details.artist}
                onChange={(e) => setDetails({ ...details, artist: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && findFromDetails()}
              />
            </label>
          </div>
          <button className="btn primary align-end" onClick={findFromDetails} disabled={!details.title.trim()}>
            Find it
          </button>
        </div>
      )}

      {state.status === 'preview' && draft && (
        <div className="preview">
          <Art src={draft.thumbnail} title={draft.title} size={56} />
          <div className="preview-meta">
            <div className="strong">{draft.title}</div>
            <div className="muted small">{draft.artist}</div>
            <div className="chips">
              {draft.sourceService && <span className="chip">{SERVICE_NAMES[draft.sourceService]} link</span>}
              {draft.needsCheck ? (
                <span className="chip warn">Matched by title search</span>
              ) : (
                <span className="chip ok">YouTube match found</span>
              )}
            </div>
            {draft.needsCheck && (
              <div className="check-note">
                Will play “{draft.matchTitle}”. Check it's the version you meant.
              </div>
            )}
          </div>
          <div className="preview-actions">
            <button className="link-btn" onClick={() => setSwapping(true)}>
              Wrong song?
            </button>
            <button className="btn primary" onClick={add} disabled={adding}>
              {adding ? 'Adding…' : 'Add to playlist'}
            </button>
          </div>
        </div>
      )}

      {swapping && draft && (
        <SwapPicker
          title={draft.title}
          artist={draft.artist}
          currentVideoId={draft.videoId}
          onClose={() => setSwapping(false)}
          onPick={(video) => {
            setState({
              status: 'preview',
              draft: { ...draft, videoId: video.videoId, matchTitle: video.title, needsCheck: false },
            })
            setSwapping(false)
          }}
        />
      )}
    </div>
  )
}

function SearchYouTube({ onAdd }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [added, setAdded] = useState(new Set())

  async function run() {
    if (!query.trim()) return
    setLoading(true)
    setError(null)
    try {
      setResults(await searchYouTube(query))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function add(r) {
    const song = songFromVideo(r.title, r.channel)
    const ok = await onAdd({
      videoId: r.videoId,
      title: song.title,
      artist: song.artist,
      thumbnail: r.thumbnail,
      matchTitle: r.title,
      sourceService: 'youtube',
      sourceUrl: `https://www.youtube.com/watch?v=${r.videoId}`,
      services: { youtube: `https://www.youtube.com/watch?v=${r.videoId}` },
      needsCheck: false,
      lookUpOtherServices: true,
    })
    if (ok) setAdded((prev) => new Set(prev).add(r.videoId))
  }

  return (
    <div className="search">
      <div className="row">
        <input
          aria-label="Search YouTube"
          placeholder="Song, artist, or both"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
        />
        <button className="btn" onClick={run} disabled={loading}>
          {loading ? 'Searching…' : 'Search'}
        </button>
      </div>
      {error && <div className="error-text">{error}</div>}
      <ul className="results">
        {results.map((r) => (
          <li key={r.videoId} className="result">
            <Art src={r.thumbnail} title={r.title} size={56} wide />
            <div className="result-meta">
              <div className="strong ellipsis">{r.title}</div>
              <div className="muted small">{r.channel}</div>
            </div>
            <button className="btn small" onClick={() => add(r)} disabled={added.has(r.videoId)}>
              {added.has(r.videoId) ? 'Added' : 'Add'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Art({ src, title, size = 48, wide = false }) {
  const [broken, setBroken] = useState(false)
  const style = { width: wide ? Math.round(size * 1.5) : size, height: size }
  if (src && !broken) return <img className="art" src={src} alt="" style={style} onError={() => setBroken(true)} />
  return (
    <div className="art art-fallback" style={style} aria-hidden="true">
      {(title || '?').charAt(0)}
    </div>
  )
}
