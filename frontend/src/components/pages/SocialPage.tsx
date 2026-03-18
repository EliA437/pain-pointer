import { useState, useRef, useEffect } from 'react'
import './SocialPage.css'
import { getPlatform } from '../../platforms'
import type { Platform } from '../../platforms'
import { platformFeatures } from '../../features'
import type { Feature } from '../../features'
import type { Tab } from '../../hooks/usePlatformTabs'
import { RedditOverview } from '../../features/reddit/RedditOverview'
import { FeatureContext } from '../../features/FeatureContext'

// ── Main component ─────────────────────────────────────

interface SocialPageProps {
  platform: string
  tabs: Tab[]
  activeTabId: string
  onAddTab: (label: string, featureId: string) => void
  onCloseTab: (tabId: string) => void
  onSetActiveTab: (tabId: string) => void
  onRemove: () => void
  token: string | null
  nicheId: string | null
  platformConfig: unknown
  onUpdatePlatformConfig: (cfg: unknown) => void
}

export function SocialPage({
  platform,
  tabs,
  activeTabId,
  onAddTab,
  onCloseTab,
  onSetActiveTab,
  onRemove,
  token,
  nicheId,
  platformConfig,
  onUpdatePlatformConfig,
}: SocialPageProps) {
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const [closingTabId, setClosingTabId] = useState<string | null>(null)

  const p = getPlatform(platform)
  if (!p) return null

  const features = platformFeatures[platform] ?? []
  const activeTab = tabs.find(t => t.id === activeTabId) ?? tabs[0]
  const openFeatureIds = new Set(tabs.map(t => t.featureId))
  const closingTab = tabs.find(t => t.id === closingTabId)

  return (
    <div className="social-page">
      {/* Header */}
      <div className="social-header">
        <div
          className="social-platform-icon"
          style={{ background: p.bgGradient ?? p.color }}
        >
          <PlatformIcon id={p.id} />
        </div>
        <div>
          <h1 className="social-title">{p.name}</h1>
          <p className="social-subtitle">Your {p.name} research workspace.</p>
        </div>
      </div>

      {/* Tab bar */}
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        accentColor={p.color}
        features={features}
        openFeatureIds={openFeatureIds}
        onSelect={onSetActiveTab}
        onRequestClose={setClosingTabId}
        onAddTab={onAddTab}
      />

      {/* Tab content */}
      <FeatureContext.Provider value={{ token, nicheId }}>
        <div className="social-tab-content">
          {activeTab.featureId === 'overview' ? (
            platform === 'reddit' ? (
              <RedditOverview
                token={token}
                nicheId={nicheId}
                config={platformConfig as { subreddits: string[] } | null}
                onUpdateConfig={cfg => onUpdatePlatformConfig(cfg)}
              />
            ) : (
              <OverviewContent p={p} />
            )
          ) : (
            <FeatureTabContent featureId={activeTab.featureId} features={features} />
          )}
        </div>
      </FeatureContext.Provider>

      {/* Remove from sidebar button */}
      <button
        className="social-remove-btn"
        onClick={() => setConfirmingRemove(true)}
        aria-label={`Remove ${p.name} from sidebar`}
      >
        Remove from sidebar
      </button>

      {/* Close-tab confirmation */}
      {closingTabId && closingTab && (
        <div className="confirm-overlay" onClick={() => setClosingTabId(null)}>
          <div className="confirm-dialog" onClick={e => e.stopPropagation()}>
            <h2 className="confirm-title">Close "{closingTab.label}"?</h2>
            <p className="confirm-body">
              This tab will be removed. You can reopen it from the&nbsp;+ menu anytime.
            </p>
            <div className="confirm-actions">
              <button className="confirm-cancel" onClick={() => setClosingTabId(null)}>
                Cancel
              </button>
              <button
                className="confirm-remove"
                onClick={() => { onCloseTab(closingTabId); setClosingTabId(null) }}
              >
                Close tab
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove-platform confirmation */}
      {confirmingRemove && (
        <div className="confirm-overlay" onClick={() => setConfirmingRemove(false)}>
          <div className="confirm-dialog" onClick={e => e.stopPropagation()}>
            <div
              className="confirm-platform-icon"
              style={{ background: p.bgGradient ?? p.color }}
            >
              <PlatformIcon id={p.id} />
            </div>
            <h2 className="confirm-title">Remove {p.name}?</h2>
            <p className="confirm-body">
              This will remove {p.name} from your sidebar. You can always add it back later.
            </p>
            <div className="confirm-actions">
              <button className="confirm-cancel" onClick={() => setConfirmingRemove(false)}>
                Cancel
              </button>
              <button className="confirm-remove" onClick={() => { setConfirmingRemove(false); onRemove() }}>
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Tab bar ────────────────────────────────────────────

interface TabBarProps {
  tabs: Tab[]
  activeTabId: string
  accentColor: string
  features: Feature[]
  openFeatureIds: Set<string>
  onSelect: (id: string) => void
  onRequestClose: (id: string) => void
  onAddTab: (label: string, featureId: string) => void
}

function TabBar({ tabs, activeTabId, accentColor, features, openFeatureIds, onSelect, onRequestClose, onAddTab }: TabBarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const addBtnRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!dropdownOpen) return
    function handler(e: MouseEvent) {
      const t = e.target as Node
      if (!addBtnRef.current?.contains(t) && !dropdownRef.current?.contains(t)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [dropdownOpen])

  return (
    <div className="tab-bar-wrap">
      <div className="tab-bar">
        {tabs.map(tab => (
          <button
            key={tab.id}
            className={`tab ${tab.id === activeTabId ? 'tab--active' : ''}`}
            style={tab.id === activeTabId ? { '--tab-accent': accentColor } as React.CSSProperties : undefined}
            onClick={() => onSelect(tab.id)}
          >
            <span className="tab-label">{tab.label}</span>
            {tabs.length > 1 && tab.featureId !== 'overview' && (
              <span
                className="tab-close"
                role="button"
                aria-label={`Close ${tab.label}`}
                onClick={e => { e.stopPropagation(); onRequestClose(tab.id) }}
              >
                <CloseIcon />
              </span>
            )}
          </button>
        ))}

        {/* New tab button */}
        <button
          ref={addBtnRef}
          className={`tab-add-btn ${dropdownOpen ? 'tab-add-btn--open' : ''}`}
          onClick={() => setDropdownOpen(o => !o)}
          aria-label="New tab"
          aria-expanded={dropdownOpen}
        >
          <PlusIcon />
        </button>
      </div>

      {/* Feature dropdown */}
      {dropdownOpen && (
        <div ref={dropdownRef} className="tab-dropdown">
          {features.length === 0 ? (
            <p className="tab-dropdown-empty">Features coming soon…</p>
          ) : (
            features.map(f => (
              <button
                key={f.id}
                className="tab-dropdown-item"
                disabled={openFeatureIds.has(f.id)}
                onClick={() => {
                  onAddTab(f.label, f.id)
                  setDropdownOpen(false)
                }}
              >
                {f.label}
                {openFeatureIds.has(f.id) && (
                  <span className="tab-dropdown-item-open">Open</span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

// ── Tab content panels ────────────────────────────────

function OverviewContent({ p }: { p: Platform }) {
  return (
    <div className="overview-content">
      <section className="social-info-section">
        <h2 className="social-info-heading">Business Use</h2>
        <div className="social-info-card">
          <p className="social-info-body">{p.info.businessUse}</p>
        </div>
      </section>

      <section className="social-info-section">
        <h2 className="social-info-heading">How Communities Work</h2>
        <div className="social-info-card">
          <p className="social-info-body">{p.info.communityModel}</p>
        </div>
      </section>

      <section className="social-info-section">
        <h2 className="social-info-heading">Key Features for Brands</h2>
        <div className="social-info-card social-info-card--list">
          {p.info.keyFeatures.map((feat, i) => (
            <div key={i} className="social-feature-row">
              <span
                className="social-feature-dot"
                style={{ background: p.bgGradient ?? p.color }}
              />
              <span className="social-feature-text">{feat}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function FeatureTabContent({ featureId, features }: { featureId: string; features: Feature[] }) {
  const feature = features.find(f => f.id === featureId)
  if (!feature) return (
    <div className="feature-placeholder">
      <p className="feature-placeholder-text">Feature not found.</p>
    </div>
  )
  return <feature.Component />
}

// ── Platform icon ─────────────────────────────────────

function PlatformIcon({ id }: { id: string }) {
  switch (id) {
    case 'reddit':
      return (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
          <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
        </svg>
      )
    case 'facebook':
      return (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      )
    case 'instagram':
      return (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
        </svg>
      )
    case 'tiktok':
      return (
        <svg width="28" height="28" viewBox="0 0 24 24" fill="white">
          <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
        </svg>
      )
    default:
      return null
  }
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}
