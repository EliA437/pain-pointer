import { useState } from 'react'

export interface Tab {
  id: string
  label: string
  featureId: string
}

interface PlatformTabState {
  tabs: Tab[]
  activeTabId: string
}

// Overview tab always has a stable id so it serialises cleanly
function makeOverviewTab(): Tab {
  return { id: 'overview', label: 'Overview', featureId: 'overview' }
}

function makeDefaultState(): PlatformTabState {
  const tab = makeOverviewTab()
  return { tabs: [tab], activeTabId: tab.id }
}

const STORAGE_KEY = 'platformTabs'

function load(): Record<string, PlatformTabState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function save(data: Record<string, PlatformTabState>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch { /* ignore quota errors */ }
}

export function usePlatformTabs() {
  const [platformTabs, setPlatformTabs] = useState<Record<string, PlatformTabState>>(load)

  function commit(next: Record<string, PlatformTabState>) {
    save(next)
    setPlatformTabs(next)
  }

  function getState(platform: string): PlatformTabState {
    return platformTabs[platform] ?? makeDefaultState()
  }

  function addTab(platform: string, label: string, featureId: string) {
    const tab: Tab = { id: crypto.randomUUID(), label, featureId }
    const current = platformTabs[platform] ?? makeDefaultState()
    commit({
      ...platformTabs,
      [platform]: { tabs: [...current.tabs, tab], activeTabId: tab.id },
    })
  }

  function closeTab(platform: string, tabId: string) {
    const current = platformTabs[platform] ?? makeDefaultState()
    const next = current.tabs.filter(t => t.id !== tabId)
    if (next.length === 0) return
    const activeTabId =
      current.activeTabId === tabId
        ? next[next.length - 1].id
        : current.activeTabId
    commit({ ...platformTabs, [platform]: { tabs: next, activeTabId } })
  }

  function setActiveTab(platform: string, tabId: string) {
    const current = platformTabs[platform] ?? makeDefaultState()
    commit({ ...platformTabs, [platform]: { ...current, activeTabId: tabId } })
  }

  return { getState, addTab, closeTab, setActiveTab }
}
