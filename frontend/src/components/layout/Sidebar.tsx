import './Sidebar.css'
import type { User } from '../../hooks/useAuth'

export type Page = 'home' | 'profile'

interface SidebarProps {
  currentPage: Page
  onNavigate: (page: Page) => void
  user: User | null
  onSignIn: () => void
}

export function Sidebar({ currentPage, onNavigate, user, onSignIn }: SidebarProps) {
  const handleProfileClick = () => {
    if (user) {
      onNavigate('profile')
    } else {
      onSignIn()
    }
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

        <nav className="sidebar-nav">
          <SidebarNavItem
            icon={<HomeIcon />}
            label="Home"
            active={currentPage === 'home'}
            onClick={() => onNavigate('home')}
          />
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
                <span className="sidebar-profile-name">
                  {user.email.split('@')[0]}
                </span>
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
        <button
          className={`bottom-bar-item ${currentPage === 'profile' ? 'active' : ''}`}
          onClick={handleProfileClick}
        >
          <UserIcon />
          <span>Profile</span>
        </button>
      </nav>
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
