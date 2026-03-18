import { useState, useEffect, useRef, useCallback } from 'react'
import { API_BASE } from '../constants'
import type { SocialPlatform } from '../platforms'
import type { Tab } from './usePlatformTabs'

// ── Types ──────────────────────────────────────────────

interface PlatformTabState {
  tabs: Tab[]
  activeTabId: string
}

interface NicheData {
  pinnedSocials: SocialPlatform[]
  platformTabs: Record<string, PlatformTabState>
  platformConfig: Record<string, unknown>
}

export interface NicheProfile {
  targetAudience: string
  location: string
  notes: string
}

const EMPTY_PROFILE: NicheProfile = {
  targetAudience: '',
  location: '',
  notes: '',
}

export interface Niche {
  id: string
  name: string
  profile: NicheProfile
  data: NicheData
}

interface Preferences {
  niches: Niche[]
  activeNicheId: string | null
}

const EMPTY_NICHE_DATA: NicheData = { pinnedSocials: [], platformTabs: {}, platformConfig: {} }
const EMPTY: Preferences = { niches: [], activeNicheId: null }

function makeOverviewTab(): Tab {
  return { id: 'overview', label: 'Overview', featureId: 'overview' }
}

function makeDefaultTabState(): PlatformTabState {
  const tab = makeOverviewTab()
  return { tabs: [tab], activeTabId: tab.id }
}

function isEmpty(prefs: Preferences): boolean {
  return prefs.niches.length === 0
}

// Migrate old flat format { pinnedSocials, platformTabs } → niche-based format
function migratePreferences(raw: unknown): Preferences {
  if (!raw || typeof raw !== 'object') return EMPTY
  const data = raw as Record<string, unknown>

  // Already new format — ensure every niche has all required fields (backwards compat)
  if (Array.isArray(data.niches)) {
    return {
      niches: (data.niches as Niche[]).map(n => ({
        ...n,
        profile: n.profile ?? EMPTY_PROFILE,
        data: {
          ...n.data,
          platformConfig: n.data?.platformConfig ?? {},
        },
      })),
      activeNicheId: (data.activeNicheId as string | null) ?? null,
    }
  }

  // Old flat format — wrap in a default niche
  if (Array.isArray(data.pinnedSocials)) {
    const migrated: Niche = {
      id: crypto.randomUUID(),
      name: 'My Niche',
      profile: EMPTY_PROFILE,
      data: {
        pinnedSocials: (data.pinnedSocials as SocialPlatform[]) ?? [],
        platformTabs: (data.platformTabs as Record<string, PlatformTabState>) ?? {},
      },
    }
    return { niches: [migrated], activeNicheId: migrated.id }
  }

  return EMPTY
}

// ── JWT decode ──────────────────────────────────────────

function decodeTokenUserId(token: string): number | null {
  try {
    const [, payload] = token.split('.')
    const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return decoded?.sub ?? null
  } catch {
    return null
  }
}

// ── localStorage helpers ────────────────────────────────

function lsKey(userId: number) {
  return `preferences_${userId}`
}

function loadLocal(userId: number): Preferences {
  try {
    const raw = localStorage.getItem(lsKey(userId))
    return raw ? migratePreferences(JSON.parse(raw)) : EMPTY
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

    const cached = loadLocal(userId)
    if (!isEmpty(cached)) setPrefs(cached)

    let cancelled = false

    fetch(`${API_BASE}/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => (r.ok ? r.json() : null))
      .then((data: unknown) => {
        if (cancelled) return

        const migrated = migratePreferences(data)
        const serverHasData = !isEmpty(migrated)

        if (serverHasData) {
          setPrefs(migrated)
          saveLocal(userId, migrated)
        } else {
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

  // ── Active niche helpers ─────────────────────────────

  function getActiveNiche(): Niche | null {
    if (!prefs.activeNicheId) return null
    return prefs.niches.find(n => n.id === prefs.activeNicheId) ?? null
  }

  function updateActiveNicheData(updater: (data: NicheData) => NicheData) {
    const active = getActiveNiche()
    if (!active) return
    const updated = { ...active, data: updater(active.data) }
    commit({ ...prefs, niches: prefs.niches.map(n => n.id === active.id ? updated : n) })
  }

  // ── Niche operations ────────────────────────────────

  const createNiche = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const newNiche: Niche = {
      id: crypto.randomUUID(),
      name: trimmed,
      profile: EMPTY_PROFILE,
      data: EMPTY_NICHE_DATA,
    }
    commit({ niches: [...prefs.niches, newNiche], activeNicheId: newNiche.id })
  }

  const updateNicheProfile = (id: string, patch: Partial<NicheProfile>) => {
    commit({
      ...prefs,
      niches: prefs.niches.map(n =>
        n.id === id ? { ...n, profile: { ...n.profile, ...patch } } : n
      ),
    })
  }

  const switchNiche = (id: string) => {
    if (prefs.niches.some(n => n.id === id)) {
      commit({ ...prefs, activeNicheId: id })
    }
  }

  const renameNiche = (id: string, name: string) => {
    const trimmed = name.trim()
    if (!trimmed) return
    commit({
      ...prefs,
      niches: prefs.niches.map(n => n.id === id ? { ...n, name: trimmed } : n),
    })
  }

  const deleteNiche = (id: string) => {
    const remaining = prefs.niches.filter(n => n.id !== id)
    // If deleting the active niche, switch to the first remaining one (or null)
    const nextActiveId =
      prefs.activeNicheId === id
        ? (remaining[0]?.id ?? null)
        : prefs.activeNicheId
    commit({ niches: remaining, activeNicheId: nextActiveId })
  }

  // ── Pinned socials (niche-scoped) ───────────────────

  const addSocial = (id: SocialPlatform) => {
    const active = getActiveNiche()
    if (!active || active.data.pinnedSocials.includes(id)) return
    updateActiveNicheData(d => ({ ...d, pinnedSocials: [...d.pinnedSocials, id] }))
  }

  const removeSocial = (id: SocialPlatform) => {
    updateActiveNicheData(d => ({ ...d, pinnedSocials: d.pinnedSocials.filter(p => p !== id) }))
  }

  // ── Platform tabs (niche-scoped) ────────────────────

  function getTabState(platform: string): PlatformTabState {
    const active = getActiveNiche()
    return active?.data.platformTabs[platform] ?? makeDefaultTabState()
  }

  function updatePlatformTabs(platform: string, next: PlatformTabState) {
    updateActiveNicheData(d => ({
      ...d,
      platformTabs: { ...d.platformTabs, [platform]: next },
    }))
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

  // ── Platform config (niche-scoped, per platform) ────

  const getActivePlatformConfig = (platform: string): unknown => {
    const active = getActiveNiche()
    return active?.data.platformConfig?.[platform] ?? null
  }

  const updateActivePlatformConfig = (platform: string, config: unknown) => {
    updateActiveNicheData(d => ({
      ...d,
      platformConfig: { ...d.platformConfig, [platform]: config },
    }))
  }

  const activeNiche = token ? getActiveNiche() : null

  return {
    niches: token ? prefs.niches.map(n => ({ id: n.id, name: n.name })) : [],
    activeNicheId: token ? prefs.activeNicheId : null,
    activeNicheName: activeNiche?.name ?? null,
    activeNicheProfile: activeNiche?.profile ?? null,
    createNiche,
    switchNiche,
    renameNiche,
    deleteNiche,
    updateNicheProfile,
    pinnedSocials: activeNiche ? activeNiche.data.pinnedSocials : [],
    addSocial,
    removeSocial,
    getTabState: activeNiche ? getTabState : () => makeDefaultTabState(),
    addTab,
    closeTab,
    setActiveTab,
    getActivePlatformConfig,
    updateActivePlatformConfig,
  }
}
