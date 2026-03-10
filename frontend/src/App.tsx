import { useState } from 'react'
import { useAuth } from './hooks/useAuth'
import { useTheme } from './hooks/useTheme'
import { Sidebar } from './components/layout/Sidebar'
import { HomePage } from './components/pages/HomePage'
import { ProfilePage } from './components/pages/ProfilePage'
import type { Page } from './components/layout/Sidebar'
import './App.css'

function App() {
  const [currentPage, setCurrentPage] = useState<Page>('home')
  const { user, loading, signInWithGoogle, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()

  if (loading) {
    return (
      <div className="app-loading">
        <div className="app-loading-spinner" />
      </div>
    )
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'home':
        return <HomePage user={user} onSignIn={signInWithGoogle} />
      case 'profile':
        return (
          <ProfilePage
            user={user}
            onSignIn={signInWithGoogle}
            onSignOut={signOut}
            theme={theme}
            onToggleTheme={toggleTheme}
          />
        )
      default:
        return <HomePage user={user} onSignIn={signInWithGoogle} />
    }
  }

  return (
    <div className="app-layout">
      <Sidebar
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        user={user}
        onSignIn={signInWithGoogle}
      />
      <main className="app-content">{renderPage()}</main>
    </div>
  )
}

export default App
