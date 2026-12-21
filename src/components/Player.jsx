import { useEffect, useRef, useState } from 'react'
import { loadYouTubeIframeAPI, formatTime } from '../lib/youtube'
import { SERVICE_NAMES } from '../lib/links'

// YouTube error codes that mean "this video won't play here"
const UNPLAYABLE = new Set([2, 5, 100, 101, 150])

export default function Player({ track, index, total, onEnded, onNext, onPrev, onUnplayable, onStarted }) {
  const mountRef = useRef(null)
  const playerRef = useRef(null)
  const readyRef = useRef(false)
  const trackRef = useRef(track)
  const handlers = useRef({})
  trackRef.current = track
  handlers.current = { onEnded, onUnplayable, onStarted }

  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState({ current: 0, duration: 0 })

  useEffect(() => {
    let destroyed = false
    loadYouTubeIframeAPI().then((YT) => {
      if (destroyed || !mountRef.current) return
      playerRef.current = new YT.Player(mountRef.current, {
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1 },
        events: {
          onReady: () => {
            readyRef.current = true
            if (trackRef.current) playerRef.current.loadVideoById(trackRef.current.video_id)
          },
          onStateChange: (e) => {
            setPlaying(e.data === YT.PlayerState.PLAYING || e.data === YT.PlayerState.BUFFERING)
            if (e.data === YT.PlayerState.PLAYING) handlers.current.onStarted?.()
            if (e.data === YT.PlayerState.ENDED) handlers.current.onEnded?.()
          },
          onError: (e) => {
            if (UNPLAYABLE.has(e.data) && trackRef.current) {
              handlers.current.onUnplayable?.(trackRef.current)
            }
          },
        },
      })
    })
    return () => {
      destroyed = true
      readyRef.current = false
      playerRef.current?.destroy?.()
      playerRef.current = null
    }
  }, [])

  // Load a new video when the track (or its chosen version) changes
  useEffect(() => {
    if (track && readyRef.current && playerRef.current) {
      playerRef.current.loadVideoById(track.video_id)
    }
    if (!track && readyRef.current) playerRef.current?.stopVideo?.()
    setTime({ current: 0, duration: track?.duration_seconds || 0 })
  }, [track?.id, track?.video_id])

  // Keep the progress bar moving
  useEffect(() => {
    const id = setInterval(() => {
      const p = playerRef.current
      if (!readyRef.current || !p?.getCurrentTime) return
      const duration = p.getDuration?.() || trackRef.current?.duration_seconds || 0
      setTime({ current: p.getCurrentTime() || 0, duration })
    }, 500)
    return () => clearInterval(id)
  }, [])

  function togglePlay() {
    const p = playerRef.current
    if (!p || !track) return
    if (playing) p.pauseVideo()
    else p.playVideo()
  }

  function seek(value) {
    playerRef.current?.seekTo?.(Number(value), true)
    setTime((t) => ({ ...t, current: Number(value) }))
  }

  const via = track?.source_service ? SERVICE_NAMES[track.source_service] : null

  return (
    <div className="player">
      <div className="player-frame">
        {!track && <div className="player-empty">Pick a song from the tracklist to start listening</div>}
        <div className="player-mount" style={{ visibility: track ? 'visible' : 'hidden' }}>
          <div ref={mountRef} />
        </div>
      </div>

      <div className="now">
        <span className="eyebrow">{track ? `Now playing · ${index + 1} of ${total}` : 'Nothing playing'}</span>
        <div className="now-row">
          <div className="now-meta">
            <div className="now-title">{track ? track.title : 'Press play on any song'}</div>
            {track && (
              <div className="muted">
                {track.artist || track.channel}
                {track.added_by ? ` · added by ${track.added_by}` : ''}
                {via ? ` from ${via}` : ''}
              </div>
            )}
          </div>
          <div className="transport">
            <button className="round" aria-label="Previous song" onClick={onPrev} disabled={!total}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M19 5L9 12l10 7z" />
                <path d="M5 5v14" />
              </svg>
            </button>
            <button className="round big" aria-label={playing ? 'Pause' : 'Play'} onClick={track ? togglePlay : onNext} disabled={!total}>
              {playing ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="5" width="4" height="14" rx="1" />
                  <rect x="14" y="5" width="4" height="14" rx="1" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>
            <button className="round" aria-label="Next song" onClick={onNext} disabled={!total}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M5 5l10 7-10 7z" />
                <path d="M19 5v14" />
              </svg>
            </button>
          </div>
        </div>
        <div className="progress">
          <span>{formatTime(time.current)}</span>
          <input
            type="range"
            aria-label="Seek"
            min="0"
            max={Math.max(1, Math.floor(time.duration))}
            step="1"
            value={Math.floor(time.current)}
            onChange={(e) => seek(e.target.value)}
            disabled={!track}
            style={{ '--pct': `${time.duration ? (time.current / time.duration) * 100 : 0}%` }}
          />
          <span>{formatTime(time.duration || null)}</span>
        </div>
      </div>
    </div>
  )
}
