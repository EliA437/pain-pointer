import { useState, useRef, useEffect } from 'react'
import './TopBar.css'
import type { User } from '../../hooks/useAuth'
import type { Niche } from '../../hooks/useUserPreferences'

interface TopBarProps {
  user: User | null
  onSignIn: () => void
  onSignOut: () => void
  niches: Niche[]
  activeNicheId: string | null
  activeNicheName: string | null
  onCreateNiche: (name: string) => void
  onSwitchNiche: (id: string) => void
  onRenameNiche: (id: string, name: string) => void
  onDeleteNiche: (id: string) => void
}

export function TopBar({
  user,
  onSignIn,
  onSignOut,
  niches,
  activeNicheId,
  activeNicheName,
  onCreateNiche,
  onSwitchNiche,
  onRenameNiche,
  onDeleteNiche,
}: TopBarProps) {
  const [open, setOpen] = useState(false)
  const [newNicheName, setNewNicheName] = useState('')
  const [showNewInput, setShowNewInput] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handler(e: MouseEvent) {
      const t = e.target as Node
      if (!btnRef.current?.contains(t) && !panelRef.current?.contains(t)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const handleCreateNiche = () => {
    const name = newNicheName.trim()
    if (!name) return
    onCreateNiche(name)
    setNewNicheName('')
    setShowNewInput(false)
  }

  const handleRenameConfirm = (id: string) => {
    const name = renameValue.trim()
    if (name) onRenameNiche(id, name)
    setRenamingId(null)
  }

  return (
    <header className="top-bar">
      {/* Logo */}
      <div className="top-bar-logo">
        <span className="top-bar-logo-text">PainPointer</span>
        {activeNicheName && (
          <>
            <span className="top-bar-logo-sep">/</span>
            <span className="top-bar-niche-name">{activeNicheName}</span>
          </>
        )}
      </div>

      {/* Settings button */}
      <button
        ref={btnRef}
        className={`top-bar-settings-btn ${open ? 'open' : ''}`}
        onClick={() => setOpen(o => !o)}
        aria-label="Settings"
        aria-expanded={open}
      >
        <GearIcon />
      </button>

      {/* Settings panel */}
      {open && (
        <div ref={panelRef} className="top-bar-panel">

          {/* Niches section */}
          <div className="tbp-section-label">WORKSPACE</div>

          {niches.length === 0 && !showNewInput && (
            <p className="tbp-empty">No niches yet.</p>
          )}

          {niches.map(n => {
            const isActive = n.id === activeNicheId
            const isRenaming = renamingId === n.id
            const isConfirmingDelete = confirmDeleteId === n.id

            if (isConfirmingDelete) {
              return (
                <div key={n.id} className="tbp-confirm-row">
                  <span className="tbp-confirm-text">Delete "{n.name}"?</span>
                  <div className="tbp-confirm-btns">
                    <button className="tbp-confirm-yes" onClick={() => { onDeleteNiche(n.id); setConfirmDeleteId(null) }}>Delete</button>
                    <button className="tbp-confirm-no" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                  </div>
                </div>
              )
            }

            if (isRenaming) {
              return (
                <div key={n.id} className="tbp-rename-row">
                  <input
                    className="tbp-rename-input"
                    value={renameValue}
                    autoFocus
                    onChange={e => setRenameValue(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleRenameConfirm(n.id); if (e.key === 'Escape') setRenamingId(null) }}
                  />
                  <button className="tbp-rename-ok" onClick={() => handleRenameConfirm(n.id)}>OK</button>
                  <button className="tbp-rename-cancel" onClick={() => setRenamingId(null)}>✕</button>
                </div>
              )
            }

            return (
              <div key={n.id} className={`tbp-niche-row ${isActive ? 'active' : ''}`}>
                <button
                  className="tbp-niche-name"
                  onClick={() => { onSwitchNiche(n.id); setOpen(false) }}
                >
                  {isActive && <CheckIcon />}
                  <span>{n.name}</span>
                </button>
                <div className="tbp-niche-actions">
                  <button
                    className="tbp-action-btn"
                    onClick={() => { setRenamingId(n.id); setRenameValue(n.name) }}
                    aria-label="Rename"
                  >
                    <PencilIcon />
                  </button>
                  <button
                    className="tbp-action-btn tbp-action-btn--delete"
                    onClick={() => setConfirmDeleteId(n.id)}
                    aria-label="Delete"
                  >
                    <TrashIcon />
                  </button>
                </div>
              </div>
            )
          })}

          {/* New niche input */}
          {showNewInput ? (
            <div className="tbp-new-row">
              <input
                className="tbp-new-input"
                value={newNicheName}
                autoFocus
                placeholder="Niche name…"
                onChange={e => setNewNicheName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleCreateNiche(); if (e.key === 'Escape') setShowNewInput(false) }}
              />
              <button className="tbp-new-ok" onClick={handleCreateNiche} disabled={!newNicheName.trim()}>Create</button>
            </div>
          ) : (
            <button className="tbp-new-btn" onClick={() => setShowNewInput(true)}>
              <PlusIcon /> New niche
            </button>
          )}

          {/* Divider */}
          <div className="tbp-divider" />

          {/* Auth */}
          {user ? (
            <div className="tbp-auth-row">
              <div className="tbp-user-info">
                <span className="tbp-user-name">{user.name}</span>
                <span className="tbp-user-email">{user.email}</span>
              </div>
              <button className="tbp-sign-out" onClick={() => { onSignOut(); setOpen(false) }}>Sign out</button>
            </div>
          ) : (
            <button className="tbp-sign-in" onClick={() => { onSignIn(); setOpen(false) }}>
              Sign in with Google
            </button>
          )}

        </div>
      )}
    </header>
  )
}

function GearIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  )
}
