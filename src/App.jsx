import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, supabaseConfigured } from './lib/supabase'
import { lookupServicesByName, songFromVideo } from './lib/links'
import { getVideos } from './lib/youtube'
import AddSong from './components/AddSong'
import Player from './components/Player'
import Playlist from './components/Playlist'
import SwapPicker from './components/SwapPicker'
import Home from './components/Home'
import NamePrompt from './components/NamePrompt'

function getPlaylistIdFromUrl() {
  return new URLSearchParams(window.location.search).get('p')
}

function readName() {
  try {
    return localStorage.getItem('mixtape:name') || ''
  } catch {
    return ''
  }
}

export default function App() {
  const [playlistId, setPlaylistId] = useState(getPlaylistIdFromUrl)
  const [playlist, setPlaylist] = useState(null)
  const [tracks, setTracks] = useState([])
  const [currentTrackId, setCurrentTrackId] = useState(null)
  const [nickname, setNickname] = useState(readName)
  const [notice, setNotice] = useState(null) // { kind: 'error' | 'info', text }
  const [swapTarget, setSwapTarget] = useState(null)
  const [copied, setCopied] = useState(false)
  const [nameRequest, setNameRequest] = useState(null) // resolver while the name prompt is open
  const skipStreak = useRef(0)

  const sortedTracks = useMemo(() => [...tracks].sort((a, b) => a.position - b.position), [tracks])
  const currentIndex = sortedTracks.findIndex((t) => t.id === currentTrackId)
  const currentTrack = currentIndex >= 0 ? sortedTracks[currentIndex] : null

  const fail = (text) => setNotice({ kind: 'error', text })

  const loadTracks = useCallback(async () => {
    if (!playlistId) return
    const { data, error } = await supabase.from('tracks').select('*').eq('playlist_id', playlistId)
    if (error) fail(error.message)
    else setTracks(data || [])
  }, [playlistId])

  // Load the playlist and keep it in sync with everyone else who has it open
  useEffect(() => {
    if (!playlistId || !supabaseConfigured()) return
    let active = true

    supabase
      .from('playlists')
      .select('*')
      .eq('id', playlistId)
      .single()
      .then(({ data, error }) => {
        if (!active) return
        if (error) fail("This playlist link doesn't work. Check you copied the whole address.")
        else setPlaylist(data)
      })
    loadTracks()

    const filter = `playlist_id=eq.${playlistId}`
    const channel = supabase
      .channel(`tracks-${playlistId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tracks', filter }, loadTracks)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tracks', filter }, loadTracks)
      // Supabase can't filter delete events, so any delete triggers a reload of this playlist
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'tracks' }, loadTracks)
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [playlistId, loadTracks])

  async function createPlaylist(name) {
    const { data, error } = await supabase
      .from('playlists')
      .insert({ name: name.trim() || 'Untitled mixtape' })
      .select()
      .single()
    if (error) return fail(error.message)
    const url = new URL(window.location.href)
    url.searchParams.set('p', data.id)
    window.history.replaceState({}, '', url)
    setPlaylist(data)
    setPlaylistId(data.id)
  }

  // Resolves with the person's name, asking for it first if this device doesn't know it yet
  async function ensureName() {
    if (nickname.trim()) return nickname.trim()
    const name = await new Promise((resolve) => setNameRequest(() => resolve))
    setNameRequest(null)
    if (name) saveNickname(name)
    return name
  }

  async function addTrack(draft) {
    const addedBy = await ensureName()
    if (!addedBy) return false
    let duration = null
    try {
      const [video] = await getVideos([draft.videoId])
      duration = video?.duration ?? null
    } catch {
      // Duration is nice to have; add the song without it
    }
    const last = sortedTracks[sortedTracks.length - 1]
    const { data, error } = await supabase
      .from('tracks')
      .insert({
        playlist_id: playlistId,
        video_id: draft.videoId,
        title: draft.title,
        artist: draft.artist,
        thumbnail: draft.thumbnail,
        added_by: addedBy,
        source_service: draft.sourceService,
        source_url: draft.sourceUrl,
        services: draft.services || {},
        needs_check: Boolean(draft.needsCheck),
        duration_seconds: duration,
        position: last ? last.position + 1 : 1,
      })
      .select()
      .single()
    if (error) {
      fail(error.message)
      return false
    }

    // Songs added from YouTube get their Apple Music/Deezer links in the background
    if (draft.lookUpOtherServices) {
      const song = songFromVideo(draft.matchTitle || draft.title, draft.artist)
      lookupServicesByName(song.title, song.artist)
        .then((services) => {
          if (Object.keys(services).length) {
            return supabase
              .from('tracks')
              .update({ services: { ...draft.services, ...services } })
              .eq('id', data.id)
          }
        })
        .catch(() => {})
    }
    return true
  }

  async function updateTrack(track, changes) {
    const { error } = await supabase.from('tracks').update(changes).eq('id', track.id)
    if (error) fail(error.message)
  }

  async function removeTrack(track) {
    if (track.id === currentTrackId) setCurrentTrackId(null)
    const { error } = await supabase.from('tracks').delete().eq('id', track.id)
    if (error) fail(error.message)
  }

  async function moveTrack(track, direction) {
    const idx = sortedTracks.findIndex((t) => t.id === track.id)
    const neighbor = sortedTracks[idx + direction]
    if (!neighbor) return
    const beyond = sortedTracks[idx + direction * 2]
    const position = beyond ? (neighbor.position + beyond.position) / 2 : neighbor.position + direction
    await updateTrack(track, { position })
  }

  async function swapVersion(track, video) {
    const changes = {
      video_id: video.videoId,
      needs_check: false,
      duration_seconds: video.duration ?? null,
    }
    // Keep album art from the original service; only replace YouTube thumbnails
    if (!track.thumbnail || track.thumbnail.includes('ytimg.com')) changes.thumbnail = video.thumbnail
    await updateTrack(track, changes)
    setSwapTarget(null)
  }

  function playAt(index) {
    if (!sortedTracks.length) return
    const i = (index + sortedTracks.length) % sortedTracks.length
    setCurrentTrackId(sortedTracks[i].id)
  }

  function handleUnplayable(track) {
    updateTrack(track, { needs_check: true })
    skipStreak.current += 1
    if (skipStreak.current >= sortedTracks.length) {
      setCurrentTrackId(null)
      fail("None of the songs could be played here. Use Swap on each one to pick another version.")
      return
    }
    setNotice({
      kind: 'info',
      text: `“${track.title}” can't be played here, so it was skipped. Use Swap to pick another version.`,
    })
    playAt(currentIndex + 1)
  }

  function saveNickname(value) {
    setNickname(value)
    try {
      localStorage.setItem('mixtape:name', value)
    } catch {
      // Name just won't be remembered next visit
    }
  }

  async function restorePlaylist() {
    const { error } = await supabase.from('playlists').update({ archived: false }).eq('id', playlistId)
    if (error) fail(error.message)
    else setPlaylist((p) => ({ ...p, archived: false }))
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      fail("Couldn't copy the link. Copy the address from your browser's address bar instead.")
    }
  }

  if (!supabaseConfigured()) {
    return (
      <div className="setup-note">
        <div className="wordmark">MIXTAPE</div>
        <p>
          Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to your environment variables,
          then redeploy (or restart the dev server). The README has the steps.
        </p>
      </div>
    )
  }

  if (!playlistId) return <Home onCreate={createPlaylist} error={notice?.kind === 'error' ? notice.text : null} />

  return (
    <div className="app">
      <header className="topbar">
        <a className="wordmark" href="/" title="All playlists">
          MIXTAPE
        </a>
        <div className="playlist-name">{playlist?.name || '…'}</div>
        <div className="topbar-right">
          <label className="you">
            You are
            <input placeholder="Your name" value={nickname} onChange={(e) => saveNickname(e.target.value)} />
          </label>
          <button className="btn" onClick={copyShareLink}>
            {copied ? 'Link copied' : 'Copy share link'}
          </button>
        </div>
      </header>

      {notice && (
        <div className={`notice ${notice.kind}`} role="status">
          <span>{notice.text}</span>
          <button className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}

      {playlist?.archived && (
        <div className="notice" role="status">
          <span>This playlist is archived, so it's hidden from the main list. You can still play and edit it.</span>
          <button className="btn small" onClick={restorePlaylist}>
            Restore
          </button>
        </div>
      )}

      <main className="layout">
        <section className="left">
          <Player
            track={currentTrack}
            index={currentIndex}
            total={sortedTracks.length}
            onEnded={() => playAt(currentIndex + 1)}
            onNext={() => playAt(currentIndex + 1)}
            onPrev={() => playAt(currentIndex <= 0 ? sortedTracks.length - 1 : currentIndex - 1)}
            onUnplayable={handleUnplayable}
            onStarted={() => (skipStreak.current = 0)}
          />
          <AddSong onAdd={addTrack} />
        </section>
        <section className="right">
          <Playlist
            tracks={sortedTracks}
            currentTrackId={currentTrackId}
            onPlay={(t) => {
              skipStreak.current = 0
              setCurrentTrackId(t.id)
            }}
            onRemove={removeTrack}
            onMove={moveTrack}
            onSwap={setSwapTarget}
            onConfirm={(t) => updateTrack(t, { needs_check: false })}
          />
        </section>
      </main>

      {nameRequest && <NamePrompt onDone={nameRequest} />}

      {swapTarget && (
        <SwapPicker
          title={swapTarget.title}
          artist={swapTarget.artist || ''}
          currentVideoId={swapTarget.video_id}
          onClose={() => setSwapTarget(null)}
          onPick={(video) => swapVersion(swapTarget, video)}
        />
      )}
    </div>
  )
}
