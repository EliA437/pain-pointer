import { useState, useEffect, useRef } from 'react'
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
}

export function Sidebar({ currentPage, onNavigate, user, onSignIn, pinnedSocials, onAddSocial }: SidebarProps) {
  const [addOpen, setAddOpen] = useState(false)
  const [dropdownTop, setDropdownTop] = useState(0)
  const addBtnRef = useRef<HTMLButtonElement>(null)
  const addDropdownRef = useRef<HTMLDivElement>(null)

  const unpinned = PLATFORMS.filter(p => !pinnedSocials.includes(p.id))

  const handleProfileClick = () => {
    if (user) {
      onNavigate('profile')
    } else {
      onSignIn()
    }
  }

  const openAdd = () => {
    if (addBtnRef.current) {
      const rect = addBtnRef.current.getBoundingClientRect()
      setDropdownTop(rect.bottom + 6)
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
      const inBtn = addBtnRef.current?.contains(target)
      const inPanel = addDropdownRef.current?.contains(target)
      if (!inBtn && !inPanel) setAddOpen(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [addOpen])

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

        <nav className="sidebar-nav">
          <SidebarNavItem
            icon={<HomeIcon />}
            label="Home"
            active={currentPage === 'home'}
            onClick={() => onNavigate('home')}
          />

          {/* Pinned social platforms */}
          {pinnedSocials.map(id => {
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

          {/* Add button — only shown when signed in */}
          {user && (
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

        {user && (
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

      {/* Desktop dropdown — outside sidebar so it never shifts layout */}
      {addOpen && (
        <div
          ref={addDropdownRef}
          className="add-dropdown"
          style={{ '--add-dropdown-top': `${dropdownTop}px` } as React.CSSProperties}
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

      {/* Mobile sheet */}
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
    </>
  )
}

// ── Sub-components ──────────────────────────────────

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

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}
