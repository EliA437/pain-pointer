import { useState, useEffect, useRef, useCallback } from 'react'
import { API_BASE } from '../constants'
import type { SocialPlatform } from '../platforms'
import type { Tab } from './usePlatformTabs'

// ── Preferences shape ──────────────────────────────────

interface PlatformTabState {
  tabs: Tab[]
  activeTabId: string
}

interface Preferences {
  pinnedSocials: SocialPlatform[]
  platformTabs: Record<string, PlatformTabState>
}

const EMPTY: Preferences = { pinnedSocials: [], platformTabs: {} }

function makeOverviewTab(): Tab {
  return { id: 'overview', label: 'Overview', featureId: 'overview' }
}

function makeDefaultTabState(): PlatformTabState {
  const tab = makeOverviewTab()
  return { tabs: [tab], activeTabId: tab.id }
}

// ── localStorage helpers ────────────────────────────────

const LS_KEY = 'preferences'

function loadLocal(): Preferences {
  try {
    // Also migrate old separate keys from previous implementation
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw)
    const oldPinned = localStorage.getItem('pinnedSocials')
    const oldTabs = localStorage.getItem('platformTabs')
    if (oldPinned || oldTabs) {
      const migrated: Preferences = {
        pinnedSocials: oldPinned ? JSON.parse(oldPinned) : [],
        platformTabs: oldTabs ? JSON.parse(oldTabs) : {},
      }
      saveLocal(migrated)
      return migrated
    }
    return EMPTY
  } catch {
    return EMPTY
  }
}

function saveLocal(prefs: Preferences) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(prefs))
  } catch { /* quota errors */ }
}

function isEmpty(prefs: Preferences): boolean {
  return prefs.pinnedSocials.length === 0 && Object.keys(prefs.platformTabs).length === 0
}

// ── Hook ───────────────────────────────────────────────

export function useUserPreferences(token: string | null) {
  const [prefs, setPrefs] = useState<Preferences>(loadLocal)
  const [synced, setSynced] = useState(false)

  // Keep a ref so async callbacks always see the latest prefs without stale closures
  const prefsRef = useRef(prefs)
  useEffect(() => { prefsRef.current = prefs })

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Immediately push prefs to the backend (no debounce)
  const pushToBackend = useCallback((data: Preferences, t: string) => {
    fetch(`${API_BASE}/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify(data),
    }).catch(() => { /* silent — next change will retry */ })
  }, [])

  // Debounced backend save
  const scheduleSave = useCallback((next: Preferences, t: string) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => pushToBackend(next, t), 800)
  }, [pushToBackend])

  // When token changes: sign-in → fetch from backend; sign-out → stop syncing (keep local data)
  useEffect(() => {
    if (!token) {
      // Stop syncing but DO NOT wipe local state — data stays until overwritten by backend on next sign-in
      setSynced(false)
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      return
    }

    let cancelled = false
    setSynced(false)

    fetch(`${API_BASE}/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => (r.ok ? r.json() : null))
      .then((data: Preferences | null) => {
        if (cancelled) return

        const serverHasData = data && (!isEmpty(data))

        if (serverHasData) {
          // Backend has saved data — use it as the source of truth
          const merged: Preferences = {
            pinnedSocials: data!.pinnedSocials ?? [],
            platformTabs: data!.platformTabs ?? {},
          }
          setPrefs(merged)
          saveLocal(merged)
        } else {
          // Backend is empty (first sign-in, or table didn't exist yet).
          // Keep local state and immediately push it up so it's saved.
          const local = prefsRef.current
          if (!isEmpty(local)) {
            pushToBackend(local, token)
          }
        }

        setSynced(true)
      })
      .catch(() => {
        if (!cancelled) setSynced(true)  // network error — work offline
      })

    return () => { cancelled = true }
  }, [token, pushToBackend])

  // ── commit: save locally + schedule backend push ───────

  function commit(next: Preferences) {
    saveLocal(next)
    setPrefs(next)
    if (token && synced) scheduleSave(next, token)
  }

  // ── Pinned socials ──────────────────────────────────────

  const addSocial = (id: SocialPlatform) => {
    if (prefs.pinnedSocials.includes(id)) return
    commit({ ...prefs, pinnedSocials: [...prefs.pinnedSocials, id] })
  }

  const removeSocial = (id: SocialPlatform) => {
    commit({ ...prefs, pinnedSocials: prefs.pinnedSocials.filter(p => p !== id) })
  }

  // ── Platform tabs ───────────────────────────────────────

  function getTabState(platform: string): PlatformTabState {
    return prefs.platformTabs[platform] ?? makeDefaultTabState()
  }

  function updatePlatformTabs(platform: string, next: PlatformTabState) {
    commit({ ...prefs, platformTabs: { ...prefs.platformTabs, [platform]: next } })
  }

  const addTab = (platform: string, label: string, featureId: string) => {
    const current = getTabState(platform)
    const tab: Tab = { id: crypto.randomUUID(), label, featureId }
    updatePlatformTabs(platform, { tabs: [...current.tabs, tab], activeTabId: tab.id })
  }

  const closeTab = (platform: string, tabId: string) => {
    const current = getTabState(platform)
    const next = current.tabs.filter(t => t.id !== tabId)
    if (next.length === 0) return
    const activeTabId =
      current.activeTabId === tabId ? next[next.length - 1].id : current.activeTabId
    updatePlatformTabs(platform, { tabs: next, activeTabId })
  }

  const setActiveTab = (platform: string, tabId: string) => {
    const current = getTabState(platform)
    updatePlatformTabs(platform, { ...current, activeTabId: tabId })
  }

  return {
    // When signed out, show nothing in the UI — but data stays in memory/localStorage
    // so it's instantly restored when the user signs back in.
    pinnedSocials: token ? prefs.pinnedSocials : [],
    addSocial,
    removeSocial,
    getTabState: token ? getTabState : () => makeDefaultTabState(),
    addTab,
    closeTab,
    setActiveTab,
  }
}
