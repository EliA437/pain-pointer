import './HomePage.css'
import type { User } from '../../hooks/useAuth'
import type { NicheProfile } from '../../hooks/useUserPreferences'

interface HomePageProps {
  user: User | null
  onSignIn: () => void
  activeNicheId: string | null
  activeNicheName: string | null
  activeNicheProfile: NicheProfile | null
  onUpdateNicheProfile: (id: string, patch: Partial<NicheProfile>) => void
}

export function HomePage({
  user,
  activeNicheId,
  activeNicheName,
}: HomePageProps) {

  // ── No niche selected ──────────────────────────────
  if (!activeNicheId) {
    return (
      <div className="home-page home-page--empty">
        <div className="home-empty-inner">
          <div className="home-empty-eyebrow">Command Center</div>
          <h1 className="home-empty-title">PainPointer</h1>
          <p className="home-empty-sub">
            {user
              ? 'Select a niche from the sidebar to open your research workspace.'
              : 'Find pain points for your business niche — sign in to get started.'}
          </p>
        </div>
      </div>
    )
  }

  // ── Niche selected ─────────────────────────────────
  return (
    <div className="home-page">
      <div className="home-header">
        <div className="home-eyebrow">Niche workspace / Strategic Intel</div>
        <div className="home-title-row">
          <h1 className="home-title">{activeNicheName}</h1>
          <div className="home-title-rule" />
        </div>
      </div>
    </div>
  )
}
