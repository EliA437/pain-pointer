import './HomePage.css'
import type { User } from '../../hooks/useAuth'

interface HomePageProps {
  user: User | null
  onSignIn: () => void
}

export function HomePage({ user }: HomePageProps) {
  return (
    <div className="home-page">
      <div className="home-header">
        <h1 className="home-title">PainPointer</h1>
        <p className="home-subtitle">
          {user
            ? `Welcome back, ${user.email.split('@')[0]}.`
            : 'Find pain points for your businesses niche.'}
        </p>
      </div>
    </div>
  )
}
