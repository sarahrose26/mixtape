import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// The home screen: every playlist in the app, newest first, with archived ones tucked away.
export default function Home({ onCreate, error }) {
  const [playlists, setPlaylists] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  async function load() {
    const { data, error: err } = await supabase
      .from('playlists')
      .select('id, name, archived, created_at, tracks(count)')
      .order('created_at', { ascending: false })
    if (err) {
      setLoadError(err.message)
      setPlaylists([])
    } else {
      setPlaylists(data || [])
    }
  }

  useEffect(() => {
    load()
  }, [])

  async function create() {
    setCreating(true)
    await onCreate(name)
    setCreating(false)
  }

  async function setArchived(playlist, archived) {
    setPlaylists((list) => list.map((p) => (p.id === playlist.id ? { ...p, archived } : p)))
    const { error: err } = await supabase.from('playlists').update({ archived }).eq('id', playlist.id)
    if (err) {
      setLoadError(err.message)
      load()
    }
  }

  const active = (playlists || []).filter((p) => !p.archived)
  const archived = (playlists || []).filter((p) => p.archived)

  return (
    <div className="home">
      <header className="home-head">
        <div className="wordmark big">MIXTAPE</div>
        <p className="tagline">
          Shared playlists for friends on different streaming services. Add songs from wherever you listen.
        </p>
      </header>

      <section className="panel home-create">
        <h2>New playlist</h2>
        <div className="row">
          <input
            aria-label="Playlist name"
            placeholder="Name your playlist"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && create()}
          />
          <button className="btn primary" onClick={create} disabled={creating}>
            {creating ? 'Creating…' : 'Create playlist'}
          </button>
        </div>
        {error && (
          <p className="error-text" role="alert">
            Couldn't create the playlist: {error}
          </p>
        )}
      </section>

      <section>
        <h2 className="home-section-title">Playlists</h2>
        {loadError && <p className="error-text">Couldn't load playlists: {loadError}</p>}
        {playlists === null && <p className="muted">Loading playlists…</p>}
        {playlists && !active.length && !loadError && (
          <p className="muted">No playlists yet. Name one above to start.</p>
        )}
        <ul className="playlist-list">
          {active.map((p) => (
            <PlaylistRow key={p.id} playlist={p} actionLabel="Archive" onAction={() => setArchived(p, true)} />
          ))}
        </ul>
      </section>

      {archived.length > 0 && (
        <section>
          <button className="link-btn archived-toggle" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? 'Hide' : 'Show'} archived playlists ({archived.length})
          </button>
          {showArchived && (
            <ul className="playlist-list archived">
              {archived.map((p) => (
                <PlaylistRow key={p.id} playlist={p} actionLabel="Restore" onAction={() => setArchived(p, false)} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

function PlaylistRow({ playlist, actionLabel, onAction }) {
  const count = playlist.tracks?.[0]?.count ?? 0
  const created = new Date(playlist.created_at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return (
    <li className="playlist-row">
      <a className="playlist-link" href={`?p=${playlist.id}`}>
        <span className="strong ellipsis">{playlist.name}</span>
        <span className="muted small">
          {count} {count === 1 ? 'song' : 'songs'} · made {created}
        </span>
      </a>
      <button className="btn small" onClick={onAction}>
        {actionLabel}
      </button>
    </li>
  )
}
