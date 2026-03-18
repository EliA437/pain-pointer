import { useState, useEffect, useRef, useCallback } from 'react'
import { API_BASE } from '../../constants'
import './RedditOverview.css'

interface RedditConfig {
  subreddits: string[]
}

interface RedditOverviewProps {
  token: string | null
  nicheId: string | null
  config: RedditConfig | null
  onUpdateConfig: (config: RedditConfig) => void
}

interface RedditPost {
  id: string
  subreddit: string
  title: string
  score: number
  num_comments: number
  created_utc: number
  url: string
}

const TARGET = 10_000
const BATCH_DELAY_MS = 1200     // base pause between batches
const RETRY_DELAYS = [3000, 8000, 20000]  // backoff on rate-limit: 3s → 8s → 20s
const PAGE_SIZE = 25

export function RedditOverview({ token, nicheId, config, onUpdateConfig }: RedditOverviewProps) {
  const subreddits = config?.subreddits ?? []

  const [activeTab, setActiveTab]       = useState<'collection' | 'posts'>('collection')
  const [inputValue, setInputValue]     = useState('')
  const [count, setCount]               = useState(0)
  const [isCollecting, setIsCollecting] = useState(false)
  const [error, setError]               = useState<string | null>(null)

  // Posts tab state
  const [posts, setPosts]         = useState<RedditPost[]>([])
  const [postsOffset, setPostsOffset] = useState(0)
  const [postsTotal, setPostsTotal]   = useState(0)
  const [postsLoading, setPostsLoading] = useState(false)

  const cursorsRef    = useRef<Record<string, number | null>>({})
  const activeRef     = useRef(false)
  const subredditsRef = useRef(subreddits)
  useEffect(() => { subredditsRef.current = subreddits }, [subreddits])

  // ── Fetch progress on mount / niche change ──
  useEffect(() => {
    if (!token || !nicheId) return
    fetch(
      `${API_BASE}/features/reddit/scrape-progress?niche_id=${encodeURIComponent(nicheId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setCount(d.count ?? 0) })
      .catch(() => {})
  }, [token, nicheId])

  // ── Fetch posts page ──
  const fetchPosts = useCallback(async (offset: number, replace: boolean) => {
    if (!token || !nicheId) return
    setPostsLoading(true)
    try {
      const r = await fetch(
        `${API_BASE}/features/reddit/posts?niche_id=${encodeURIComponent(nicheId)}&offset=${offset}&limit=${PAGE_SIZE}`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
      if (!r.ok) return
      const d = await r.json()
      setPosts(prev => replace ? (d.posts ?? []) : [...prev, ...(d.posts ?? [])])
      setPostsTotal(d.total ?? 0)
      setPostsOffset(offset + (d.posts?.length ?? 0))
    } finally {
      setPostsLoading(false)
    }
  }, [token, nicheId])

  // Load first page when switching to posts tab
  useEffect(() => {
    if (activeTab === 'posts' && token && nicheId) {
      setPosts([])
      setPostsOffset(0)
      fetchPosts(0, true)
    }
  }, [activeTab, token, nicheId, fetchPosts])

  // ── Single batch call (with retry on rate-limit / transient errors) ──
  const runBatch = useCallback(async (subreddit: string): Promise<{ total: number; more: boolean }> => {
    if (!token || !nicheId) return { total: 0, more: false }
    const cursor = cursorsRef.current[subreddit] ?? null

    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
      if (!activeRef.current) return { total: 0, more: false }

      try {
        const resp = await fetch(`${API_BASE}/features/reddit/scrape-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ niche_id: nicheId, subreddit, before: cursor }),
        })

        // Auth / not-found errors → stop immediately, no retry
        if (resp.status === 401 || resp.status === 403 || resp.status === 404) {
          return { total: 0, more: false }
        }

        // Rate-limit or upstream error (502/503/429) → wait and retry
        if (!resp.ok) {
          const delay = RETRY_DELAYS[attempt]
          if (delay === undefined) return { total: 0, more: false }  // out of retries
          setError(`PullPush rate limit — retrying in ${delay / 1000}s…`)
          await new Promise(r => setTimeout(r, delay))
          setError(null)
          continue
        }

        const data = await resp.json()
        const total: number = data.total ?? 0
        const batchSize: number = data.batch_size ?? 0
        setCount(total)
        // next_before is null when the backend couldn't advance the cursor
        const nextCursor: number | null = data.next_before ?? null
        cursorsRef.current[subreddit] = nextCursor
        // more=true only if we got posts, backend says not done, AND cursor actually advanced
        const more = batchSize > 0 && !data.done && nextCursor !== null
        return { total, more }

      } catch {
        // Network error — short retry
        const delay = RETRY_DELAYS[attempt]
        if (delay === undefined) return { total: 0, more: false }
        await new Promise(r => setTimeout(r, delay))
      }
    }

    return { total: 0, more: false }
  }, [token, nicheId])

  // ── Collection loop ──
  const startCollecting = useCallback(async () => {
    if (subredditsRef.current.length === 0 || activeRef.current) return
    subredditsRef.current.forEach(s => { cursorsRef.current[s] = null })
    activeRef.current = true
    setIsCollecting(true)
    setError(null)
    try {
      let keepGoing = true
      while (activeRef.current && keepGoing) {
        let anyProgress = false
        for (const s of subredditsRef.current) {
          if (!activeRef.current) break
          const { total, more } = await runBatch(s)
          if (more) anyProgress = true
          if (total >= TARGET) { activeRef.current = false; break }
          await new Promise(r => setTimeout(r, BATCH_DELAY_MS))
        }
        if (!anyProgress) keepGoing = false
      }
    } catch (e) {
      setError(String(e))
    } finally {
      activeRef.current = false
      setIsCollecting(false)
    }
  }, [runBatch])

  const stopCollecting = () => { activeRef.current = false; setIsCollecting(false) }

  // ── Subreddit management ──
  const addSubreddit = () => {
    const name = inputValue.trim().toLowerCase().replace(/^r\//, '')
    if (!name || subreddits.includes(name)) { setInputValue(''); return }
    onUpdateConfig({ subreddits: [...subreddits, name] })
    setInputValue('')
  }
  const removeSubreddit = (name: string) => {
    onUpdateConfig({ subreddits: subreddits.filter(s => s !== name) })
    delete cursorsRef.current[name]
  }
  const handleInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') addSubreddit()
  }

  const pct = Math.min(100, Math.round((count / TARGET) * 100))

  return (
    <div className="reddit-overview">
      {/* Sub-tab bar */}
      <div className="reddit-subtab-bar">
        <button
          className={`reddit-subtab ${activeTab === 'collection' ? 'reddit-subtab--active' : ''}`}
          onClick={() => setActiveTab('collection')}
        >
          Collection
        </button>
        <button
          className={`reddit-subtab ${activeTab === 'posts' ? 'reddit-subtab--active' : ''}`}
          onClick={() => setActiveTab('posts')}
        >
          Scraped Posts
          {count > 0 && <span className="reddit-subtab-badge">{count.toLocaleString()}</span>}
        </button>
      </div>

      {/* ── Collection tab ── */}
      {activeTab === 'collection' && (
        <>
          <div className="reddit-ov-section">
            <h2 className="reddit-ov-heading">Data Collection</h2>
            <p className="reddit-ov-sub">
              Add the Reddit communities you want to pull pain-point posts from for this niche.
              PainPointer will collect up to {TARGET.toLocaleString()} posts to power your research tools.
            </p>
          </div>

          <div className="reddit-ov-section">
            <h3 className="reddit-ov-label">Communities</h3>
            <div className="reddit-subreddit-list">
              {subreddits.map(s => (
                <span key={s} className="reddit-subreddit-tag">
                  r/{s}
                  <button className="reddit-tag-remove" onClick={() => removeSubreddit(s)} aria-label={`Remove r/${s}`}>×</button>
                </span>
              ))}
              <div className="reddit-subreddit-input-wrap">
                <span className="reddit-subreddit-prefix">r/</span>
                <input
                  className="reddit-subreddit-input"
                  value={inputValue}
                  onChange={e => setInputValue(e.target.value)}
                  onKeyDown={handleInputKey}
                  placeholder="add subreddit…"
                />
                <button className="reddit-subreddit-add-btn" onClick={addSubreddit} disabled={!inputValue.trim()}>
                  Add
                </button>
              </div>
            </div>
          </div>

          {subreddits.length > 0 && (
            <div className="reddit-ov-section">
              <div className="reddit-progress-header">
                <h3 className="reddit-ov-label">Collection Progress</h3>
                <span className="reddit-progress-count">{count.toLocaleString()} / {TARGET.toLocaleString()}</span>
              </div>
              <div className="reddit-progress-bar-track">
                <div className="reddit-progress-bar-fill" style={{ width: `${pct}%` }} />
              </div>
              <p className="reddit-progress-pct">{pct}% complete</p>
              {error && <p className="reddit-error">{error}</p>}
              <div className="reddit-collect-row">
                {count >= TARGET ? (
                  <span className="reddit-collect-done">✓ Collection complete</span>
                ) : isCollecting ? (
                  <button className="reddit-collect-btn reddit-collect-btn--stop" onClick={stopCollecting}>
                    <StopIcon /> Stop Collecting
                  </button>
                ) : (
                  <button className="reddit-collect-btn" onClick={startCollecting}>
                    <PlayIcon /> {count > 0 ? 'Continue Collecting' : 'Start Collecting'}
                  </button>
                )}
                {isCollecting && <span className="reddit-collecting-label">Collecting posts…</span>}
              </div>
            </div>
          )}

          {subreddits.length === 0 && (
            <div className="reddit-ov-empty">
              <p>Add at least one community above to get started.</p>
            </div>
          )}
        </>
      )}

      {/* ── Posts tab ── */}
      {activeTab === 'posts' && (
        <div className="reddit-posts-tab">
          {posts.length === 0 && !postsLoading && (
            <div className="reddit-ov-empty">
              <p>No posts collected yet. Start collecting from the Collection tab.</p>
            </div>
          )}

          {posts.length > 0 && (
            <>
              <p className="reddit-posts-meta">
                Showing {posts.length.toLocaleString()} of {postsTotal.toLocaleString()} posts · sorted by score
              </p>
              <div className="reddit-posts-list">
                {posts.map(post => (
                  <a
                    key={post.id}
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="reddit-post-row"
                  >
                    <div className="reddit-post-score">
                      <ArrowUpIcon />
                      <span>{post.score.toLocaleString()}</span>
                    </div>
                    <div className="reddit-post-body">
                      <span className="reddit-post-title">{post.title}</span>
                      <div className="reddit-post-meta">
                        <span className="reddit-post-sub">r/{post.subreddit}</span>
                        <span className="reddit-post-comments">💬 {post.num_comments.toLocaleString()}</span>
                        <span className="reddit-post-date">{formatDate(post.created_utc)}</span>
                      </div>
                    </div>
                    <ExternalLinkIcon />
                  </a>
                ))}
              </div>

              {postsOffset < postsTotal && (
                <button
                  className="reddit-load-more"
                  onClick={() => fetchPosts(postsOffset, false)}
                  disabled={postsLoading}
                >
                  {postsLoading ? 'Loading…' : `Load more (${(postsTotal - postsOffset).toLocaleString()} remaining)`}
                </button>
              )}
            </>
          )}

          {postsLoading && posts.length === 0 && (
            <div className="reddit-posts-loading">Loading posts…</div>
          )}
        </div>
      )}
    </div>
  )
}

function formatDate(utc: number): string {
  if (!utc) return ''
  return new Date(utc * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function PlayIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
}

function StopIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
}

function ArrowUpIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="18 15 12 9 6 15" />
    </svg>
  )
}

function ExternalLinkIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: 'var(--color-muted)' }}>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  )
}
