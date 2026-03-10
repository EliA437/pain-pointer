import './ProfilePage.css'
import { Avatar } from '../layout/Sidebar'
import type { User } from '../../hooks/useAuth'
import type { Theme } from '../../hooks/useTheme'

interface ProfilePageProps {
  user: User | null
  onSignIn: () => void
  onSignOut: () => void
  theme: Theme
  onToggleTheme: () => void
}

export function ProfilePage({ user, onSignIn, onSignOut, theme, onToggleTheme }: ProfilePageProps) {
  if (!user) {
    return (
      <div className="profile-page">
        <div className="profile-header">
          <h1 className="profile-title">Profile</h1>
          <p className="profile-subtitle">Sign in to view and manage your account.</p>
        </div>
        <div className="profile-card">
          <button className="btn-google" onClick={onSignIn}>
            <GoogleIcon />
            Sign in with Google
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="profile-page">
      <div className="profile-header">
        <h1 className="profile-title">Profile</h1>
        <p className="profile-subtitle">Manage your account and settings.</p>
      </div>

      {/* Account card */}
      <section className="profile-section">
        <h2 className="section-label">Account</h2>
        <div className="profile-card profile-identity">
          <Avatar email={user.email} size={48} />
          <div className="profile-identity-info">
            <span className="profile-identity-name">{user.email.split('@')[0]}</span>
            <span className="profile-identity-email">{user.email}</span>
            <span className="profile-identity-id">ID: {user.user_id}</span>
          </div>
        </div>
      </section>

      {/* Settings */}
      <section className="profile-section">
        <h2 className="section-label">Settings</h2>
        <div className="profile-card">
          <div className="settings-row">
            <div className="settings-row-left">
              <span className="settings-row-label">Appearance</span>
              <span className="settings-row-description">
                {theme === 'dark' ? 'Dark mode' : 'Light mode'}
              </span>
            </div>
            <button
              className={`theme-toggle ${theme}`}
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            >
              <span className="theme-toggle-thumb" />
              <span className="theme-toggle-icon theme-toggle-icon--moon">🌙</span>
              <span className="theme-toggle-icon theme-toggle-icon--sun">☀️</span>
            </button>
          </div>
        </div>
      </section>

      {/* Session */}
      <section className="profile-section">
        <h2 className="section-label">Session</h2>
        <div className="profile-card">
          <button className="btn-signout" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </section>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
    </svg>
  )
}
