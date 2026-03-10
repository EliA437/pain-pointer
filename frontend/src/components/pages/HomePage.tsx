import { useState, useCallback, useEffect } from 'react'
import './HomePage.css'
import type { User } from '../../hooks/useAuth'
import type { NicheProfile } from '../../hooks/useUserPreferences'

interface HomePageProps {
  user: User | null
  onSignIn: () => void
  activeNicheId: string | null
  activeNicheName: string | null
  activeNicheProfile: NicheProfile | null
  onUpdateNicheProfile: (id: string, patch: Partial<NicheProfile>) => void
}

const PROFILE_FIELDS: { key: keyof NicheProfile; label: string; placeholder: string; multiline?: boolean }[] = [
  { key: 'targetAudience', label: 'Target Audience', placeholder: 'e.g. Women 25–45, small business owners…' },
  { key: 'location',       label: 'Location',        placeholder: 'e.g. United States, Global, Southeast Asia…' },
  { key: 'notes',          label: 'Notes',           placeholder: 'Any extra context about this niche…', multiline: true },
]

const EMPTY_DRAFT: NicheProfile = { targetAudience: '', location: '', notes: '' }

export function HomePage({
  user,
  activeNicheId,
  activeNicheName,
  activeNicheProfile,
  onUpdateNicheProfile,
}: HomePageProps) {
  const saved = activeNicheProfile ?? EMPTY_DRAFT

  // Draft mirrors the saved state; changes diverge until the user saves
  const [draft, setDraft] = useState<NicheProfile>(saved)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saved'>('idle')

  // Reset draft whenever the active niche changes
  useEffect(() => {
    setDraft(activeNicheProfile ?? EMPTY_DRAFT)
    setSaveStatus('idle')
  }, [activeNicheId, activeNicheProfile])

  const isDirty = PROFILE_FIELDS.some(({ key }) => draft[key] !== saved[key])

  const handleChange = useCallback((key: keyof NicheProfile, value: string) => {
    setDraft(d => ({ ...d, [key]: value }))
    setSaveStatus('idle')
  }, [])

  const handleSave = () => {
    if (!activeNicheId) return
    onUpdateNicheProfile(activeNicheId, draft)
    setSaveStatus('saved')
    // Reset the "Saved" label after 2 s
    setTimeout(() => setSaveStatus('idle'), 2000)
  }

  // ── No niche selected ──────────────────────────────
  if (!activeNicheId) {
    return (
      <div className="home-page">
        <div className="home-header">
          <h1 className="home-title">PainPointer</h1>
          <p className="home-subtitle home-subtitle-prompt">
            {user
              ? 'Please select the niche you would like to work in.'
              : "Find pain points for your business's niche."}
          </p>
        </div>
      </div>
    )
  }

  // ── Niche selected ─────────────────────────────────
  return (
    <div className="home-page">
      <div className="home-header">
        <h1 className="home-title">{activeNicheName}</h1>
        <p className="home-subtitle">Niche workspace</p>
      </div>

      <section className="niche-profile-section">
        <h2 className="niche-profile-heading">Profile</h2>
        <p className="niche-profile-subheading">
          You don't need to fill this out, but it will help some features give you even better data.
        </p>

        <div className="niche-profile-fields">
          {PROFILE_FIELDS.map(({ key, label, placeholder, multiline }) => (
            <div key={key} className="niche-profile-field">
              <label className="niche-field-label" htmlFor={`niche-field-${key}`}>
                {label}
              </label>
              {multiline ? (
                <textarea
                  id={`niche-field-${key}`}
                  className="niche-field-input niche-field-textarea"
                  value={draft[key]}
                  onChange={e => handleChange(key, e.target.value)}
                  placeholder={placeholder}
                  rows={3}
                />
              ) : (
                <input
                  id={`niche-field-${key}`}
                  className="niche-field-input"
                  type="text"
                  value={draft[key]}
                  onChange={e => handleChange(key, e.target.value)}
                  placeholder={placeholder}
                />
              )}
            </div>
          ))}
        </div>

        <div className="niche-profile-actions">
          <button
            className={`niche-save-btn ${saveStatus === 'saved' ? 'saved' : ''}`}
            onClick={handleSave}
            disabled={!isDirty && saveStatus !== 'saved'}
          >
            {saveStatus === 'saved' ? (
              <>
                <CheckIcon /> Saved
              </>
            ) : (
              'Save Profile'
            )}
          </button>
          {isDirty && (
            <span className="niche-unsaved-badge">Unsaved changes</span>
          )}
        </div>
      </section>
    </div>
  )
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}
