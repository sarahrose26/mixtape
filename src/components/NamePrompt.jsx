import { useEffect, useRef, useState } from 'react'

// Asks for a name the first time someone adds a song on this device.
export default function NamePrompt({ onDone }) {
  const [name, setName] = useState('')
  const dialogRef = useRef(null)

  useEffect(() => {
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal()
  }, [])

  return (
    <dialog ref={dialogRef} className="swap name-prompt" onCancel={() => onDone(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) onDone(name.trim())
        }}
      >
        <h3>What's your name?</h3>
        <p className="muted">It shows next to the songs you add, so everyone knows who picked what.</p>
        <input
          aria-label="Your name"
          placeholder="Your name"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
        <div className="swap-actions">
          <button type="button" className="btn" onClick={() => onDone(null)}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            Add song
          </button>
        </div>
      </form>
    </dialog>
  )
}
