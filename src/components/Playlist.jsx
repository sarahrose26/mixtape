import { useEffect, useRef, useState } from 'react'
import { SERVICE_NAMES, openInLinks } from '../lib/links'
import { Art } from './AddSong'

export default function Playlist({ tracks, currentTrackId, onPlay, onRemove, onMove, onSwap, onConfirm }) {
  const totalSeconds = tracks.reduce((sum, t) => sum + (t.duration_seconds || 0), 0)
  const minutes = Math.round(totalSeconds / 60)

  return (
    <div className="playlist">
      <h2>
        Tracklist
        {tracks.length > 0 && (
          <span className="count">
            {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
            {minutes ? ` · ${minutes} min` : ''}
          </span>
        )}
      </h2>

      {!tracks.length && (
        <p className="muted">
          No songs yet. Paste a link from any service, or search YouTube. Everyone with the share link sees new
          songs as they're added.
        </p>
      )}

      <ol className="tracks">
        {tracks.map((t, i) => (
          <li key={t.id} className={`track ${t.id === currentTrackId ? 'playing' : ''}`}>
            <div className="track-row">
              <button className="track-main" onClick={() => onPlay(t)} aria-label={`Play ${t.title}`}>
                <span className="track-num">{String(i + 1).padStart(2, '0')}</span>
                <Art src={t.thumbnail} title={t.title} size={48} />
                <span className="track-meta">
                  <span className="strong ellipsis">{t.title}</span>
                  <span className="muted small">
                    {t.artist || t.channel}
                    {t.added_by ? ` · added by ${t.added_by}` : ''}
                    {t.source_service ? `${t.added_by ? '' : ' ·'} from ${SERVICE_NAMES[t.source_service]}` : ''}
                  </span>
                </span>
              </button>
              <TrackMenu
                isFirst={i === 0}
                isLast={i === tracks.length - 1}
                onMoveUp={() => onMove(t, -1)}
                onMoveDown={() => onMove(t, 1)}
                onSwap={() => onSwap(t)}
                onRemove={() => onRemove(t)}
              />
            </div>

            {t.needs_check && (
              <div className="check-banner">
                <span>Matched by title search, so check it's the right version.</span>
                <span className="check-actions">
                  <button className="link-btn" onClick={() => onSwap(t)}>Swap</button>
                  <button className="link-btn" onClick={() => onConfirm(t)}>It's right</button>
                </span>
              </div>
            )}

            <div className="chips indent">
              {openInLinks(t).map((l) => (
                <a key={l.key} href={l.href} target="_blank" rel="noreferrer" className="chip link">
                  Open in {l.label}
                </a>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function TrackMenu({ isFirst, isLast, onMoveUp, onMoveDown, onSwap, onRemove }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const act = (fn) => () => {
    setOpen(false)
    fn()
  }

  return (
    <div className="menu-wrap" ref={ref}>
      <button className="icon-btn" aria-label="Song options" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className="menu" role="menu">
          <button role="menuitem" onClick={act(onMoveUp)} disabled={isFirst}>Move up</button>
          <button role="menuitem" onClick={act(onMoveDown)} disabled={isLast}>Move down</button>
          <button role="menuitem" onClick={act(onSwap)}>Swap version</button>
          <button role="menuitem" className="danger" onClick={act(onRemove)}>Remove</button>
        </div>
      )}
    </div>
  )
}
