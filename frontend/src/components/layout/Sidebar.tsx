import { useState, useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import './Sidebar.css'
import type { User } from '../../hooks/useAuth'
import { PLATFORMS } from '../../platforms'
import type { SocialPlatform } from '../../platforms'

export type Page = 'home' | 'profile' | SocialPlatform

interface SidebarProps {
  currentPage: Page
  onNavigate: (page: Page) => void
  user: User | null
  onSignIn: () => void
  pinnedSocials: SocialPlatform[]
  onAddSocial: (id: SocialPlatform) => void
  niches: { id: string; name: string }[]
  activeNicheId: string | null
  activeNicheName: string | null
  onCreateNiche: (name: string) => void
  onSwitchNiche: (id: string) => void
  onRenameNiche: (id: string, name: string) => void
  onDeleteNiche: (id: string) => void
}

export function Sidebar({
  currentPage, onNavigate, user, onSignIn,
  pinnedSocials, onAddSocial,
  niches, activeNicheId, activeNicheName, onCreateNiche, onSwitchNiche,
  onRenameNiche, onDeleteNiche,
}: SidebarProps) {
  // ── Add platform dropdown state ──
  const [addOpen, setAddOpen] = useState(false)
  const [addDropdownTop, setAddDropdownTop] = useState(0)
  const addBtnRef = useRef<HTMLButtonElement>(null)
  const addDropdownRef = useRef<HTMLDivElement>(null)

  // ── Niche switcher state ──
  const [nicheOpen, setNicheOpen] = useState(false)
  const [nicheDropdownTop, setNicheDropdownTop] = useState(0)
  const [creatingNiche, setCreatingNiche] = useState(false)
  const [newNicheName, setNewNicheName] = useState('')
  const nicheBtnRef = useRef<HTMLButtonElement>(null)
  const nicheDropdownRef = useRef<HTMLDivElement>(null)
  const nicheInputRef = useRef<HTMLInputElement>(null)
  const inlineInputRef = useRef<HTMLInputElement>(null)

  const unpinned = PLATFORMS.filter(p => !pinnedSocials.includes(p.id))

  const handleProfileClick = () => {
    if (user) onNavigate('profile')
    else onSignIn()
  }

  // ── Add dropdown ──────────────────────────────────
  const openAdd = () => {
    if (addBtnRef.current) {
      const rect = addBtnRef.current.getBoundingClientRect()
      setAddDropdownTop(rect.bottom + 6)
    }
    setAddOpen(o => !o)
  }

  const handleAddPlatform = (id: SocialPlatform) => {
    onAddSocial(id)
    setAddOpen(false)
  }

  useEffect(() => {
    if (!addOpen) return
    function handleClick(e: MouseEvent) {
      const target = e.target as Node
      if (!addBtnRef.current?.contains(target) && !addDropdownRef.current?.contains(target)) {
        setAddOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [addOpen])

  // ── Niche dropdown ─────────────────────────────────
  const openNiche = () => {
    if (nicheBtnRef.current) {
      const rect = nicheBtnRef.current.getBoundingClientRect()
      setNicheDropdownTop(rect.bottom + 6)
    }
    setNicheOpen(o => !o)
    setCreatingNiche(false)
    setNewNicheName('')
  }

  const handleSwitchNiche = (id: string) => {
    onSwitchNiche(id)
    setNicheOpen(false)
    setCreatingNiche(false)
  }

  const handleStartCreate = () => {
    setCreatingNiche(true)
    setNewNicheName('')
    // Focus the input after render
    setTimeout(() => nicheInputRef.current?.focus(), 0)
  }

  const handleCreateSubmit = () => {
    if (!newNicheName.trim()) return
    onCreateNiche(newNicheName.trim())
    setNicheOpen(false)
    setCreatingNiche(false)
    setNewNicheName('')
  }

  const handleNicheInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleCreateSubmit()
    if (e.key === 'Escape') { setCreatingNiche(false); setNewNicheName('') }
  }

  // ── Per-niche rename / delete state ──
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const startRename = (id: string, currentName: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setRenamingId(id)
    setRenameValue(currentName)
    setConfirmDeleteId(null)
    setTimeout(() => {
      document.getElementById(`niche-rename-input-${id}`)?.focus()
    }, 0)
  }

  const commitRename = (id: string) => {
    if (renameValue.trim()) onRenameNiche(id, renameValue.trim())
    setRenamingId(null)
    setRenameValue('')
  }

  const handleRenameKey = (id: string, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); commitRename(id) }
    if (e.key === 'Escape') { setRenamingId(null); setRenameValue('') }
  }

  const askDeleteNiche = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setConfirmDeleteId(id)
    setRenamingId(null)
  }

  const confirmDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    onDeleteNiche(id)
    setConfirmDeleteId(null)
    if (nicheOpen && niches.length <= 1) setNicheOpen(false)
  }

  const cancelDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    setConfirmDeleteId(null)
  }

  // Inline create (when no niches exist)
  const [inlineCreating, setInlineCreating] = useState(false)
  const [inlineName, setInlineName] = useState('')

  const handleInlineCreate = () => {
    if (!inlineName.trim()) return
    onCreateNiche(inlineName.trim())
    setInlineCreating(false)
    setInlineName('')
  }

  const handleInlineKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleInlineCreate()
    if (e.key === 'Escape') { setInlineCreating(false); setInlineName('') }
  }

  useEffect(() => {
    if (!nicheOpen) return
    function handleClick(e: MouseEvent) {
      const target = e.target as Node
      if (!nicheBtnRef.current?.contains(target) && !nicheDropdownRef.current?.contains(target)) {
        setNicheOpen(false)
        setCreatingNiche(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [nicheOpen])

  // ── Niche section rendering ────────────────────────
  const renderNicheSection = () => {
    if (!user) return null

    // No niches yet — show inline create prompt
    if (niches.length === 0) {
      if (inlineCreating) {
        return (
          <div className="niche-area">
            <div className="niche-inline-create">
              <input
                ref={inlineInputRef}
                className="niche-inline-input"
                value={inlineName}
                onChange={e => setInlineName(e.target.value)}
                onKeyDown={handleInlineKey}
                placeholder="Niche name..."
                autoFocus
              />
              <button
                className="niche-inline-confirm"
                onClick={handleInlineCreate}
                disabled={!inlineName.trim()}
              >
                Create
              </button>
            </div>
          </div>
        )
      }
      return (
        <div className="niche-area">
          <button className="niche-create-prompt" onClick={() => setInlineCreating(true)}>
            <PlusIcon />
            <span>Create your first niche</span>
          </button>
        </div>
      )
    }

    // Has niches — show active niche name + change button
    return (
      <div className="niche-area">
        <span className="niche-area-label">Niche</span>
        <button
          ref={nicheBtnRef}
          className={`niche-switch-btn ${nicheOpen ? 'open' : ''}`}
          onClick={openNiche}
          aria-expanded={nicheOpen}
        >
          <span className="niche-switch-name">{activeNicheName ?? 'Select niche'}</span>
          <ChevronDownIcon />
        </button>
      </div>
    )
  }

  return (
    <>
      {/* ── Desktop left sidebar ── */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">
            <CrosshairIcon />
          </div>
          <span className="sidebar-logo-text">PainPointer</span>
        </div>

        {renderNicheSection()}

        <nav className="sidebar-nav">
          <SidebarNavItem
            icon={<HomeIcon />}
            label="Home"
            active={currentPage === 'home'}
            onClick={() => onNavigate('home')}
          />

          {/* Pinned social platforms — only shown when a niche is active */}
          {activeNicheId && pinnedSocials.map(id => {
            const platform = PLATFORMS.find(p => p.id === id)!
            return (
              <SidebarNavItem
                key={id}
                icon={
                  <span
                    className="sidebar-platform-dot"
                    style={{ background: platform.bgGradient ?? platform.color }}
                  />
                }
                label={platform.name}
                active={currentPage === id}
                onClick={() => onNavigate(id)}
              />
            )
          })}

          {/* Add button — only shown when signed in and a niche is active */}
          {user && activeNicheId && (
            <div className="add-menu-wrap">
              <button
                ref={addBtnRef}
                className={`sidebar-add-btn ${addOpen ? 'open' : ''}`}
                onClick={openAdd}
                aria-label="Add platform"
                aria-expanded={addOpen}
              >
                <PlusIcon />
                <span>Add</span>
              </button>
            </div>
          )}
        </nav>

        <button
          className={`sidebar-profile-btn ${currentPage === 'profile' ? 'active' : ''}`}
          onClick={handleProfileClick}
          aria-label="Profile and settings"
        >
          <Avatar email={user?.email} />
          <div className="sidebar-profile-info">
            {user ? (
              <>
                <span className="sidebar-profile-name">{user.email.split('@')[0]}</span>
                <span className="sidebar-profile-email">{user.email}</span>
              </>
            ) : (
              <>
                <span className="sidebar-profile-name">Sign in</span>
                <span className="sidebar-profile-email">Click to authenticate</span>
              </>
            )}
          </div>
          <ChevronRightIcon />
        </button>
      </aside>

      {/* ── Mobile bottom bar ── */}
      <nav className="bottom-bar" aria-label="Main navigation">
        <button
          className={`bottom-bar-item ${currentPage === 'home' ? 'active' : ''}`}
          onClick={() => onNavigate('home')}
        >
          <HomeIcon />
          <span>Home</span>
        </button>

        {/* Niche switcher on mobile */}
        {user && (
          <button
            className={`bottom-bar-item bottom-bar-niche ${nicheOpen ? 'active' : ''}`}
            onClick={openNiche}
            aria-label="Switch niche"
          >
            <NicheIcon />
            <span className="bottom-bar-niche-label">
              {activeNicheName ? activeNicheName : 'Niche'}
            </span>
          </button>
        )}

        {user && activeNicheId && (
          <button
            className={`bottom-bar-item bottom-bar-add ${addOpen ? 'active' : ''}`}
            onClick={openAdd}
            aria-label="Add platform"
          >
            <PlusIcon />
            <span>Add</span>
          </button>
        )}

        <button
          className={`bottom-bar-item ${currentPage === 'profile' ? 'active' : ''}`}
          onClick={handleProfileClick}
        >
          <UserIcon />
          <span>Profile</span>
        </button>
      </nav>

      {/* ── Desktop: add platform dropdown ── */}
      {addOpen && (
        <div
          ref={addDropdownRef}
          className="add-dropdown"
          style={{ '--add-dropdown-top': `${addDropdownTop}px` } as React.CSSProperties}
        >
          {unpinned.length === 0 ? (
            <p className="add-dropdown-empty">All platforms added.</p>
          ) : (
            unpinned.map(p => (
              <button
                key={p.id}
                className="add-dropdown-item"
                onClick={() => handleAddPlatform(p.id)}
              >
                <span
                  className="add-dropdown-item-dot"
                  style={{ background: p.bgGradient ?? p.color }}
                />
                {p.name}
              </button>
            ))
          )}
        </div>
      )}

      {/* ── Mobile: add platform sheet ── */}
      {addOpen && (
        <div className="add-dropdown-mobile">
          {unpinned.length === 0 ? (
            <p className="add-dropdown-empty">All platforms added.</p>
          ) : (
            unpinned.map(p => (
              <button
                key={p.id}
                className="add-dropdown-item"
                onClick={() => handleAddPlatform(p.id)}
              >
                <span
                  className="add-dropdown-item-dot"
                  style={{ background: p.bgGradient ?? p.color }}
                />
                {p.name}
              </button>
            ))
          )}
        </div>
      )}

      {/* ── Desktop: niche dropdown ── */}
      {nicheOpen && user && (
        <div
          ref={nicheDropdownRef}
          className="niche-dropdown"
          style={{ '--niche-dropdown-top': `${nicheDropdownTop}px` } as React.CSSProperties}
        >
          {niches.map(n => (
            <NicheDropdownRow
              key={n.id}
              niche={n}
              isActive={n.id === activeNicheId}
              isRenaming={renamingId === n.id}
              renameValue={renameValue}
              isConfirmingDelete={confirmDeleteId === n.id}
              onSelect={() => handleSwitchNiche(n.id)}
              onStartRename={e => startRename(n.id, n.name, e)}
              onRenameChange={setRenameValue}
              onRenameKey={e => handleRenameKey(n.id, e)}
              onRenameBlur={() => commitRename(n.id)}
              onAskDelete={e => askDeleteNiche(n.id, e)}
              onConfirmDelete={e => confirmDelete(n.id, e)}
              onCancelDelete={cancelDelete}
            />
          ))}

          <div className="niche-dropdown-divider" />

          {creatingNiche ? (
            <div className="niche-new-form">
              <input
                ref={nicheInputRef}
                className="niche-new-input"
                value={newNicheName}
                onChange={e => setNewNicheName(e.target.value)}
                onKeyDown={handleNicheInputKey}
                placeholder="Niche name..."
                autoFocus
              />
              <button
                className="niche-new-confirm"
                onClick={handleCreateSubmit}
                disabled={!newNicheName.trim()}
              >
                Create
              </button>
            </div>
          ) : (
            <button className="niche-dropdown-new" onClick={handleStartCreate}>
              <PlusIcon />
              New Niche
            </button>
          )}
        </div>
      )}

      {/* ── Mobile: niche sheet ── */}
      {nicheOpen && user && (
        <div className="niche-dropdown-mobile">
          <div className="niche-dropdown-mobile-header">
            <span>Switch Niche</span>
            <button className="niche-dropdown-mobile-close" onClick={() => setNicheOpen(false)}>
              <CloseIcon />
            </button>
          </div>

          {niches.map(n => (
            <NicheDropdownRow
              key={n.id}
              niche={n}
              isActive={n.id === activeNicheId}
              isRenaming={renamingId === n.id}
              renameValue={renameValue}
              isConfirmingDelete={confirmDeleteId === n.id}
              onSelect={() => handleSwitchNiche(n.id)}
              onStartRename={e => startRename(n.id, n.name, e)}
              onRenameChange={setRenameValue}
              onRenameKey={e => handleRenameKey(n.id, e)}
              onRenameBlur={() => commitRename(n.id)}
              onAskDelete={e => askDeleteNiche(n.id, e)}
              onConfirmDelete={e => confirmDelete(n.id, e)}
              onCancelDelete={cancelDelete}
            />
          ))}

          {niches.length === 0 && (
            <p className="add-dropdown-empty">No niches yet.</p>
          )}

          <div className="niche-dropdown-divider" />

          {creatingNiche ? (
            <div className="niche-new-form">
              <input
                ref={nicheInputRef}
                className="niche-new-input"
                value={newNicheName}
                onChange={e => setNewNicheName(e.target.value)}
                onKeyDown={handleNicheInputKey}
                placeholder="Niche name..."
                autoFocus
              />
              <button
                className="niche-new-confirm"
                onClick={handleCreateSubmit}
                disabled={!newNicheName.trim()}
              >
                Create
              </button>
            </div>
          ) : (
            <button className="niche-dropdown-new" onClick={handleStartCreate}>
              <PlusIcon />
              New Niche
            </button>
          )}
        </div>
      )}
    </>
  )
}

// ── Sub-components ──────────────────────────────────

interface NicheDropdownRowProps {
  niche: { id: string; name: string }
  isActive: boolean
  isRenaming: boolean
  renameValue: string
  isConfirmingDelete: boolean
  onSelect: () => void
  onStartRename: (e: React.MouseEvent) => void
  onRenameChange: (v: string) => void
  onRenameKey: (e: KeyboardEvent<HTMLInputElement>) => void
  onRenameBlur: () => void
  onAskDelete: (e: React.MouseEvent) => void
  onConfirmDelete: (e: React.MouseEvent) => void
  onCancelDelete: (e: React.MouseEvent) => void
}

function NicheDropdownRow({
  niche, isActive, isRenaming, renameValue, isConfirmingDelete,
  onSelect, onStartRename, onRenameChange, onRenameKey, onRenameBlur,
  onAskDelete, onConfirmDelete, onCancelDelete,
}: NicheDropdownRowProps) {
  if (isConfirmingDelete) {
    return (
      <div className={`niche-dropdown-item niche-item-confirm ${isActive ? 'active' : ''}`}>
        <span className="niche-item-confirm-text">Delete "{niche.name}"?</span>
        <div className="niche-item-confirm-btns">
          <button className="niche-item-confirm-yes" onClick={onConfirmDelete}>Delete</button>
          <button className="niche-item-confirm-no" onClick={onCancelDelete}>Cancel</button>
        </div>
      </div>
    )
  }

  if (isRenaming) {
    return (
      <div className="niche-dropdown-item niche-item-renaming">
        <input
          id={`niche-rename-input-${niche.id}`}
          className="niche-rename-input"
          value={renameValue}
          onChange={e => onRenameChange(e.target.value)}
          onKeyDown={onRenameKey}
          onBlur={onRenameBlur}
          onClick={e => e.stopPropagation()}
          autoFocus
        />
      </div>
    )
  }

  return (
    <div
      className={`niche-dropdown-item niche-item-row ${isActive ? 'active' : ''}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={e => e.key === 'Enter' && onSelect()}
    >
      <span className="niche-dropdown-check">
        {isActive && <CheckIcon />}
      </span>
      <span className="niche-item-name">{niche.name}</span>
      <div className="niche-item-actions">
        <button
          className="niche-item-action-btn"
          onClick={onStartRename}
          aria-label={`Rename ${niche.name}`}
          title="Rename"
        >
          <PencilIcon />
        </button>
        <button
          className="niche-item-action-btn niche-item-action-delete"
          onClick={onAskDelete}
          aria-label={`Delete ${niche.name}`}
          title="Delete"
        >
          <TrashIcon />
        </button>
      </div>
    </div>
  )
}

function SidebarNavItem({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      className={`sidebar-nav-item ${active ? 'active' : ''}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

export function Avatar({ email, size = 32 }: { email?: string; size?: number }) {
  const initial = email ? email[0].toUpperCase() : '?'
  const palette = ['#4f8ef7', '#e05b5b', '#48c78e', '#f5b942', '#9b59b6']
  const color = email ? palette[email.charCodeAt(0) % palette.length] : '#444'
  return (
    <div
      className="avatar"
      style={{ width: size, height: size, background: color, fontSize: size * 0.44 }}
      aria-hidden="true"
    >
      {initial}
    </div>
  )
}

// ── Icons ────────────────────────────────────────────

function CrosshairIcon() {
  return (
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ fontSize: 'inherit' }}>
      <circle cx="12" cy="12" r="10" />
      <line x1="22" y1="12" x2="18" y2="12" />
      <line x1="6" y1="12" x2="2" y2="12" />
      <line x1="12" y1="6" x2="12" y2="2" />
      <line x1="12" y1="22" x2="12" y2="18" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

function HomeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  )
}

function UserIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

function NicheIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

function ChevronDownIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 12 15 18 9" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  )
}
