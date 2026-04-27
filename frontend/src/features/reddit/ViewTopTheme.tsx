import { useState, useEffect, useCallback } from 'react'
import { useFeatureContext } from '../FeatureContext'
import { API_BASE } from '../../constants'
import './ViewTopTheme.css'

interface Theme {
  theme: string
  summary: string
  severity: number
  count: number
  example_title: string
  category: string
  related_posts?: { title: string; url: string; subreddit?: string }[]
}

interface ThemeResult {
  themes: Theme[]
  subreddits: string[]
  post_count: number
  cached: boolean
  created_at: number
}

const CATEGORY_COLOR: Record<string, string> = {
  'Frustration':       '#e05b5b',
  'How-To Request':    '#60a5fa',
  'Broken/Not Working':'#f97316',
  'Feature Request':   '#a78bfa',
  'Complaint':         '#f43f5e',
  'Cost/Value':        '#facc15',
  'Other':             '#6b7280',
}

function severityColor(s: number): string {
  if (s <= 3) return '#48c78e'
  if (s <= 6) return '#f0c060'
  if (s <= 8) return '#ff7f50'
  return '#e05b5b'
}

function timeAgo(ts: number): string {
  const diff = Math.floor((Date.now() / 1000) - ts)
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export function ViewTopTheme() {
  const { token, nicheId, platformConfig } = useFeatureContext()
  const subreddits = platformConfig?.subreddits ?? []

  const [result, setResult]   = useState<ThemeResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState<string | null>(null)

  const fetchThemes = useCallback(async (force = false) => {
    if (!token || !nicheId || subreddits.length === 0) return
    setLoading(true)
    setError(null)
    try {
      const resp = await fetch(`${API_BASE}/features/reddit/top-theme-today`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ niche_id: nicheId, subreddits, force }),
      })
      const data = await resp.json()
      if (!resp.ok) {
        setError(data.error ?? 'Unknown error')
        return
      }
      setResult(data)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }, [token, nicheId, subreddits])

  // Auto-fetch on mount if there are subreddits
  useEffect(() => {
    if (subreddits.length > 0 && !result) {
      fetchThemes(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, nicheId])

  // ── No subreddits ──────────────────────────────────────
  if (subreddits.length === 0) {
    return (
      <div className="vtt-empty-wrap">
        <div className="vtt-empty">
          <p className="vtt-empty-title">No communities configured</p>
          <p className="vtt-empty-sub">
            Go to the Overview tab and add at least one subreddit to start seeing today's top themes.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="vtt">
      {/* Header */}
      <div className="vtt-header">
        <div className="vtt-header-left">
          <h2 className="vtt-title">Today's Top Themes</h2>
          <p className="vtt-sub">
            Hot posts from {subreddits.map(s => `r/${s}`).join(', ')} · analyzed by AI
          </p>
        </div>
        <div className="vtt-header-right">
          {result && (
            <span className="vtt-timestamp">
              {result.cached ? 'Cached · ' : ''}{timeAgo(result.created_at)}
              {result.post_count > 0 && ` · ${result.post_count} posts`}
            </span>
          )}
          <button
            className="vtt-refresh-btn"
            onClick={() => fetchThemes(true)}
            disabled={loading}
          >
            {loading ? <SpinnerIcon /> : <RefreshIcon />}
            {loading ? 'Analyzing…' : result ? 'Refresh' : 'Analyze Now'}
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="vtt-error">
          {error}
          <button className="vtt-error-retry" onClick={() => fetchThemes(true)}>Retry</button>
        </div>
      )}

      {/* Loading skeleton */}
      {loading && !result && (
        <div className="vtt-skeletons">
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="vtt-skeleton" />
          ))}
        </div>
      )}

      {/* Theme cards */}
      {result && result.themes.length > 0 && (
        <div className="vtt-themes">
          {result.themes.map((theme, i) => (
            <div key={i} className="vtt-card">
              <div className="vtt-card-rank">#{i + 1}</div>

              <div className="vtt-card-body">
                <div className="vtt-card-top">
                  <span className="vtt-card-name">{theme.theme}</span>
                  <div className="vtt-card-badges">
                    <span
                      className="vtt-severity-badge"
                      style={{
                        color: severityColor(theme.severity),
                        borderColor: severityColor(theme.severity),
                        background: `${severityColor(theme.severity)}18`,
                      }}
                    >
                      {theme.severity}/10
                    </span>
                    <span
                      className="vtt-category-badge"
                      style={{ color: CATEGORY_COLOR[theme.category] ?? '#6b7280' }}
                    >
                      {theme.category}
                    </span>
                  </div>
                </div>

                <p className="vtt-card-summary">{theme.summary}</p>

                <div className="vtt-card-bottom">
                  <span className="vtt-card-count">{theme.count} posts</span>
                  <span className="vtt-card-example">"{theme.example_title}"</span>
                </div>

                {theme.related_posts && theme.related_posts.length > 0 && (
                  <div className="vtt-related">
                    <span className="vtt-related-label">Open related posts:</span>
                    <div className="vtt-related-links">
                      {theme.related_posts.map((post, idx) => (
                        <a
                          key={`${post.url}-${idx}`}
                          href={post.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="vtt-related-link"
                        >
                          {post.subreddit ? `r/${post.subreddit} · ` : ''}
                          {post.title}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* No results after load */}
      {result && result.themes.length === 0 && !loading && (
        <div className="vtt-empty-wrap">
          <div className="vtt-empty">
            <p className="vtt-empty-title">No themes found</p>
            <p className="vtt-empty-sub">Try refreshing or check that your subreddits have active posts today.</p>
          </div>
        </div>
      )}
    </div>
  )
}

function RefreshIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  )
}

function SpinnerIcon() {
  return <span className="vtt-spin" />
}
