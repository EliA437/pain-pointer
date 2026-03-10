import { useState } from 'react'
import { useAuth } from './hooks/useAuth'
import { useTheme } from './hooks/useTheme'
import { usePlatformTabs } from './hooks/usePlatformTabs'
import { Sidebar } from './components/layout/Sidebar'
import { HomePage } from './components/pages/HomePage'
import { ProfilePage } from './components/pages/ProfilePage'
import { SocialPage } from './components/pages/SocialPage'
import type { Page } from './components/layout/Sidebar'
import type { SocialPlatform } from './platforms'
import { PLATFORMS } from './platforms'
import './App.css'

function usePinnedSocials() {
  const [pinnedSocials, setPinnedSocials] = useState<SocialPlatform[]>(() => {
    try {
      const saved = localStorage.getItem('pinnedSocials')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  const addSocial = (id: SocialPlatform) => {
    setPinnedSocials(prev => {
      if (prev.includes(id)) return prev
      const next = [...prev, id]
      localStorage.setItem('pinnedSocials', JSON.stringify(next))
      return next
    })
  }

  const removeSocial = (id: SocialPlatform) => {
    setPinnedSocials(prev => {
      const next = prev.filter(p => p !== id)
      localStorage.setItem('pinnedSocials', JSON.stringify(next))
      return next
    })
  }

  return { pinnedSocials, addSocial, removeSocial }
}

function App() {
  const [currentPage, setCurrentPage] = useState<Page>('home')
  const { user, loading, signInWithGoogle, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { pinnedSocials, addSocial, removeSocial } = usePinnedSocials()
  const { getState, addTab, closeTab, setActiveTab } = usePlatformTabs()

  if (loading) {
    return (
      <div className="app-loading">
        <div className="app-loading-spinner" />
      </div>
    )
  }

  const isSocialPage = PLATFORMS.some(p => p.id === currentPage)

  const renderPage = () => {
    if (isSocialPage) {
      const { tabs, activeTabId } = getState(currentPage)
      return (
        <SocialPage
          platform={currentPage}
          tabs={tabs}
          activeTabId={activeTabId}
          onAddTab={(label, featureId) => addTab(currentPage, label, featureId)}
          onCloseTab={(tabId) => closeTab(currentPage, tabId)}
          onSetActiveTab={(tabId) => setActiveTab(currentPage, tabId)}
          onRemove={() => {
            removeSocial(currentPage as SocialPlatform)
            setCurrentPage('home')
          }}
        />
      )
    }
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
    <>
      <Sidebar
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        user={user}
        onSignIn={signInWithGoogle}
        pinnedSocials={pinnedSocials}
        onAddSocial={addSocial}
      />
      <main className="app-content">{renderPage()}</main>
    </>
  )
}

export default App
