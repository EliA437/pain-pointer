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
  onRemoveSocial: (id: SocialPlatform) => void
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
  pinnedSocials, onAddSocial, onRemoveSocial,
  niches, activeNicheId, activeNicheName, onCreateNiche, onSwitchNiche,
  onRenameNiche, onDeleteNiche,
}: SidebarProps) {
  // ── Platform menu state ──
  const [platformMenuId, setPlatformMenuId] = useState<string | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const platformMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!platformMenuId) return
    function handleClick(e: MouseEvent) {
      if (platformMenuRef.current && !platformMenuRef.current.contains(e.target as Node)) {
        setPlatformMenuId(null)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [platformMenuId])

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
            const menuOpen = platformMenuId === id
            return (
              <div key={id} className="platform-nav-wrap" ref={menuOpen ? platformMenuRef : null}>
                <button
                  className={`sidebar-nav-item platform-nav-item ${currentPage === id ? 'active' : ''}`}
                  onClick={() => onNavigate(id)}
                >
                  <span className="platform-nav-name">{platform.name}</span>
                  <span
                    className={`platform-menu-trigger ${menuOpen ? 'open' : ''}`}
                    role="button"
                    aria-label={`${platform.name} options`}
                    onClick={e => { e.stopPropagation(); setPlatformMenuId(o => o === id ? null : id) }}
                  >
                    <ChevronDownIcon />
                  </span>
                </button>
                {menuOpen && (
                  <div className="platform-menu-dropdown">
                    <button
                      className="platform-menu-item platform-menu-item--danger"
                      onClick={() => { setPlatformMenuId(null); setConfirmRemoveId(id) }}
                    >
                      Remove from sidebar
                    </button>
                  </div>
                )}
              </div>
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

      {/* ── Platform remove confirmation ── */}
      {confirmRemoveId && (() => {
        const platform = PLATFORMS.find(p => p.id === confirmRemoveId)!
        return (
          <div className="sidebar-confirm-overlay" onClick={() => setConfirmRemoveId(null)}>
            <div className="sidebar-confirm-dialog" onClick={e => e.stopPropagation()}>
              <h2 className="sidebar-confirm-title">Remove {platform.name}?</h2>
              <p className="sidebar-confirm-body">
                Are you sure? All progress will be lost on this social media page.
              </p>
              <div className="sidebar-confirm-actions">
                <button className="sidebar-confirm-cancel" onClick={() => setConfirmRemoveId(null)}>
                  Cancel
                </button>
                <button
                  className="sidebar-confirm-remove"
                  onClick={() => {
                    onRemoveSocial(confirmRemoveId as SocialPlatform)
                    setConfirmRemoveId(null)
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          </div>
        )
      })()}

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

// ── Platform icons (sidebar-sized) ───────────────────

function SidebarPlatformIcon({ id, color }: { id: string; color: string }) {
  switch (id) {
    case 'reddit':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill={color}>
          <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
        </svg>
      )
    case 'facebook':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill={color}>
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      )
    case 'instagram':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24">
          <defs>
            <linearGradient id="ig-grad-sidebar" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f09433" />
              <stop offset="25%" stopColor="#e6683c" />
              <stop offset="50%" stopColor="#dc2743" />
              <stop offset="75%" stopColor="#cc2366" />
              <stop offset="100%" stopColor="#bc1888" />
            </linearGradient>
          </defs>
          <path fill="url(#ig-grad-sidebar)" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
        </svg>
      )
    case 'tiktok':
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ color }}>
          <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
        </svg>
      )
    default:
      return null
  }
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
