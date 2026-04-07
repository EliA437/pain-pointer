import { useState } from 'react'
import { useAuth } from './hooks/useAuth'
import { useTheme } from './hooks/useTheme'
import { useUserPreferences } from './hooks/useUserPreferences'
import { Sidebar } from './components/layout/Sidebar'
import { HomePage } from './components/pages/HomePage'
import { ProfilePage } from './components/pages/ProfilePage'
import { SocialPage } from './components/pages/SocialPage'
import type { Page } from './components/layout/Sidebar'
import type { SocialPlatform } from './platforms'
import { PLATFORMS } from './platforms'
import './App.css'

function App() {
  const [currentPage, setCurrentPage] = useState<Page>('home')
  const { token, user, loading, signInWithGoogle, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const {
    niches,
    activeNicheId,
    activeNicheName,
    activeNicheProfile,
    createNiche,
    switchNiche,
    renameNiche,
    deleteNiche,
    updateNicheProfile,
    pinnedSocials,
    addSocial,
    removeSocial,
    getTabState,
    addTab,
    closeTab,
    setActiveTab,
    getActivePlatformConfig,
    updateActivePlatformConfig,
  } = useUserPreferences(token)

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
      const { tabs, activeTabId } = getTabState(currentPage)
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
          token={token}
          nicheId={activeNicheId}
          platformConfig={getActivePlatformConfig(currentPage)}
          onUpdatePlatformConfig={(cfg) => updateActivePlatformConfig(currentPage, cfg)}
        />
      )
    }
    switch (currentPage) {
      case 'home':
        return (
          <HomePage
            user={user}
            onSignIn={signInWithGoogle}
            activeNicheId={activeNicheId}
            activeNicheName={activeNicheName}
            activeNicheProfile={activeNicheProfile}
            onUpdateNicheProfile={updateNicheProfile}
          />
        )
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
        return (
          <HomePage
            user={user}
            onSignIn={signInWithGoogle}
            activeNicheId={activeNicheId}
            activeNicheName={activeNicheName}
            activeNicheProfile={activeNicheProfile}
            onUpdateNicheProfile={updateNicheProfile}
          />
        )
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
        niches={niches}
        activeNicheId={activeNicheId}
        activeNicheName={activeNicheName}
        onCreateNiche={createNiche}
        onSwitchNiche={(id) => { switchNiche(id); setCurrentPage('home') }}
        onRenameNiche={renameNiche}
        onDeleteNiche={deleteNiche}
      />
      <main className="app-content">{renderPage()}</main>
    </>
  )
}

export default App
