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

function isEmpty(prefs: Preferences): boolean {
  return prefs.pinnedSocials.length === 0 && Object.keys(prefs.platformTabs).length === 0
}

// ── JWT decode (payload only, no verification needed on client) ──

function decodeTokenUserId(token: string): number | null {
  try {
    const [, payload] = token.split('.')
    const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return decoded?.sub ?? null
  } catch {
    return null
  }
}

// ── localStorage helpers (keyed by user ID) ────────────

function lsKey(userId: number) {
  return `preferences_${userId}`
}

function loadLocal(userId: number): Preferences {
  try {
    const raw = localStorage.getItem(lsKey(userId))
    return raw ? JSON.parse(raw) : EMPTY
  } catch {
    return EMPTY
  }
}

function saveLocal(userId: number, prefs: Preferences) {
  try {
    localStorage.setItem(lsKey(userId), JSON.stringify(prefs))
  } catch { /* quota errors */ }
}

// ── Hook ───────────────────────────────────────────────

export function useUserPreferences(token: string | null) {
  const [prefs, setPrefs] = useState<Preferences>(EMPTY)
  const [synced, setSynced] = useState(false)
  const [currentUserId, setCurrentUserId] = useState<number | null>(null)

  const prefsRef = useRef(prefs)
  useEffect(() => { prefsRef.current = prefs })

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const pushToBackend = useCallback((data: Preferences, t: string) => {
    fetch(`${API_BASE}/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify(data),
    }).catch(() => {})
  }, [])

  const scheduleSave = useCallback((next: Preferences, t: string) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => pushToBackend(next, t), 800)
  }, [pushToBackend])

  useEffect(() => {
    if (!token) {
      // Signed out — clear UI, stop syncing, keep per-user localStorage intact
      setSynced(false)
      setCurrentUserId(null)
      setPrefs(EMPTY)
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      return
    }

    const userId = decodeTokenUserId(token)
    if (!userId) return

    setCurrentUserId(userId)
    setSynced(false)

    // Show this user's cached data instantly while we wait for the backend
    const cached = loadLocal(userId)
    if (!isEmpty(cached)) setPrefs(cached)

    let cancelled = false

    fetch(`${API_BASE}/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => (r.ok ? r.json() : null))
      .then((data: Preferences | null) => {
        if (cancelled) return

        const serverHasData = data && !isEmpty(data)

        if (serverHasData) {
          // Backend is source of truth for this user
          const merged: Preferences = {
            pinnedSocials: data!.pinnedSocials ?? [],
            platformTabs: data!.platformTabs ?? {},
          }
          setPrefs(merged)
          saveLocal(userId, merged)
        } else {
          // No backend data — upload whatever local cache this user has
          const local = loadLocal(userId)
          if (!isEmpty(local)) {
            pushToBackend(local, token)
          }
        }

        setSynced(true)
      })
      .catch(() => {
        if (!cancelled) setSynced(true)
      })

    return () => { cancelled = true }
  }, [token, pushToBackend])

  // ── commit ─────────────────────────────────────────────

  function commit(next: Preferences) {
    if (!currentUserId) return
    saveLocal(currentUserId, next)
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
    pinnedSocials: token ? prefs.pinnedSocials : [],
    addSocial,
    removeSocial,
    getTabState: token ? getTabState : () => makeDefaultTabState(),
    addTab,
    closeTab,
    setActiveTab,
  }
}
