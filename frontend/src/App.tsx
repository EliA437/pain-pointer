import { useAuth } from './hooks/useAuth'
import { useTheme } from './hooks/useTheme'
import { useUserPreferences } from './hooks/useUserPreferences'
import { TopBar } from './components/layout/TopBar'
import { SocialPage } from './components/pages/SocialPage'
import './App.css'

function App() {
  const { token, user, loading, signInWithGoogle, signOut } = useAuth()
  useTheme()
  const {
    niches,
    activeNicheId,
    activeNicheName,
    createNiche,
    switchNiche,
    renameNiche,
    deleteNiche,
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

  const { tabs, activeTabId } = getTabState('reddit')

  return (
    <>
      <TopBar
        user={user}
        onSignIn={signInWithGoogle}
        onSignOut={signOut}
        niches={niches}
        activeNicheId={activeNicheId}
        activeNicheName={activeNicheName}
        onCreateNiche={createNiche}
        onSwitchNiche={switchNiche}
        onRenameNiche={renameNiche}
        onDeleteNiche={deleteNiche}
      />
      <main className="app-content">
        {activeNicheId ? (
          <SocialPage
            platform="reddit"
            tabs={tabs}
            activeTabId={activeTabId}
            onAddTab={(label, featureId) => addTab('reddit', label, featureId)}
            onCloseTab={(tabId) => closeTab('reddit', tabId)}
            onSetActiveTab={(tabId) => setActiveTab('reddit', tabId)}
            token={token}
            nicheId={activeNicheId}
            platformConfig={getActivePlatformConfig('reddit')}
            onUpdatePlatformConfig={(cfg) => updateActivePlatformConfig('reddit', cfg)}
          />
        ) : (
          <div className="app-no-niche">
            <p className="app-no-niche-title">Welcome to PainPointer</p>
            <p className="app-no-niche-sub">
              Open settings <GearInlineIcon /> in the top right to create your first niche.
            </p>
          </div>
        )}
      </main>
    </>
  )
}

function GearInlineIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline', verticalAlign: 'middle', margin: '0 2px' }}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}

export default App
