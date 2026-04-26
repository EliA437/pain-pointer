import { useState, useEffect, useRef, useCallback } from 'react'
import { API_BASE } from '../../constants'
import './RedditOverview.css'

// ── Popular subreddits shown when picker is empty ───────
interface SubredditEntry { name: string; description: string; subscribers?: number }

const POPULAR_SUBREDDITS: SubredditEntry[] = [
  { name: 'entrepreneur',        description: 'Starting and growing a business' },
  { name: 'startups',            description: 'Startup culture, funding, and growth' },
  { name: 'smallbusiness',       description: 'Small business owners and side hustles' },
  { name: 'personalfinance',     description: 'Budgeting, saving, and debt payoff' },
  { name: 'RealEstate',          description: 'Buying, selling, and renting property' },
  { name: 'realestateinvesting', description: 'Real estate investment strategies' },
  { name: 'ecommerce',           description: 'Online stores and dropshipping' },
  { name: 'Parenting',           description: 'Parenting advice and family life' },
  { name: 'fitness',             description: 'Working out, training, and nutrition' },
  { name: 'loseit',              description: 'Weight loss journeys and advice' },
  { name: 'keto',                description: 'Ketogenic diet and low-carb eating' },
  { name: 'Skincare',            description: 'Skincare routines and product reviews' },
  { name: 'jobs',                description: 'Job searching, interviews, and hiring' },
  { name: 'remotework',          description: 'Working from home and remote jobs' },
  { name: 'programming',         description: 'Software development and coding' },
  { name: 'webdev',              description: 'Web development front-end and back-end' },
  { name: 'marketing',           description: 'Digital and traditional marketing' },
  { name: 'SEO',                 description: 'Search engine optimization strategies' },
  { name: 'investing',           description: 'Stock market and investing strategies' },
  { name: 'CryptoCurrency',      description: 'Crypto markets and blockchain news' },
  { name: 'DIY',                 description: 'Home improvement and repair projects' },
  { name: 'travel',              description: 'Travel tips, destinations, and stories' },
  { name: 'dogs',                description: 'Dog care, training, and breeds' },
  { name: 'cats',                description: 'Cat behavior and care' },
  { name: 'Cooking',             description: 'Home cooking recipes and techniques' },
  { name: 'EatCheapAndHealthy',  description: 'Budget-friendly healthy meals' },
  { name: 'photography',         description: 'Photography gear, tips, and critique' },
  { name: 'freelance',           description: 'Freelancing tips, clients, and rates' },
  { name: 'digitalnomad',        description: 'Working while traveling the world' },
  { name: 'SaaS',                description: 'SaaS products and business models' },
]

function fmtSubscribers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M members`
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K members`
  return `${n} members`
}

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

  const [searchQuery, setSearchQuery]     = useState('')
  const [pickerOpen, setPickerOpen]       = useState(false)
  const [confirmingChange, setConfirmingChange] = useState(false)
  const [searchResults, setSearchResults] = useState<SubredditEntry[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [count, setCount]               = useState(0)
  const [isCollecting, setIsCollecting] = useState(false)
  const [error, setError]               = useState<string | null>(null)

  const pickerRef   = useRef<HTMLDivElement>(null)
  const searchRef   = useRef<HTMLInputElement>(null)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Close picker on outside click
  useEffect(() => {
    if (!pickerOpen) return
    function handler(e: MouseEvent) {
      if (!pickerRef.current?.contains(e.target as Node)) setPickerOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [pickerOpen])

  // Debounced live search from Reddit's public API
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^r\//, '')
    if (!q) { setSearchResults([]); setSearchLoading(false); return }

    setSearchLoading(true)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(async () => {
      try {
        const url = `https://www.reddit.com/subreddits/search.json?q=${encodeURIComponent(q)}&limit=15&include_over_18=false`
        const resp = await fetch(url, { headers: { 'User-Agent': 'PainPointer/1.0' } })
        if (!resp.ok) throw new Error('failed')
        const data = await resp.json()
        const children = data?.data?.children ?? []
        const results: SubredditEntry[] = children.map((c: { data: { display_name: string; subscribers: number; public_description: string } }) => ({
          name: c.data.display_name,
          description: (c.data.public_description || '').replace(/\n/g, ' ').slice(0, 80),
          subscribers: c.data.subscribers ?? 0,
        }))
        setSearchResults(results)
      } catch {
        setSearchResults([])
      } finally {
        setSearchLoading(false)
      }
    }, 350)

    return () => { if (searchTimer.current) clearTimeout(searchTimer.current) }
  }, [searchQuery])

  // Posts tab state
  const [posts, setPosts]         = useState<RedditPost[]>([])
  const [postsOffset, setPostsOffset] = useState(0)
  const [postsTotal, setPostsTotal]   = useState(0)
  const [postsLoading, setPostsLoading] = useState(false)

  // Single subreddit: subreddits[0] or undefined
  const activeSubreddit = subreddits[0] ?? null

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

  // Load first page of posts on mount / niche change
  useEffect(() => {
    if (token && nicheId) {
      setPosts([])
      setPostsOffset(0)
      fetchPosts(0, true)
    }
  }, [token, nicheId, fetchPosts])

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

  // ── Subreddit management (single per niche) ──
  const selectSubreddit = (name: string) => {
    const clean = name.trim().replace(/^r\//, '')
    if (!clean) return
    if (activeSubreddit) delete cursorsRef.current[activeSubreddit]
    onUpdateConfig({ subreddits: [clean] })
    setPickerOpen(false)
    setSearchQuery('')
    setSearchResults([])
  }
  const clearSubreddit = () => {
    if (activeSubreddit) delete cursorsRef.current[activeSubreddit]
    onUpdateConfig({ subreddits: [] })
  }

  // What to show in the dropdown
  const query = searchQuery.trim().toLowerCase().replace(/^r\//, '')
  const isSearching = query.length > 0
  const displayItems: SubredditEntry[] = isSearching ? searchResults : POPULAR_SUBREDDITS

  // Show "use as-is" option when user typed something not matching results exactly
  const hasExactMatch = searchResults.some(s => s.name.toLowerCase() === query)
  const showCustom = isSearching && !searchLoading && query.length > 1 && !hasExactMatch

  const pct = Math.min(100, Math.round((count / TARGET) * 100))

  return (
    <div className="reddit-overview">

      {/* ── Collection ── */}
      <div className="reddit-ov-section">
        <h2 className="reddit-ov-heading">Data Collection</h2>
        <p className="reddit-ov-sub">
          Pick a subreddit for this niche. PainPointer will collect up to {TARGET.toLocaleString()} posts to power your AI research tools.
        </p>
      </div>

      <div className="reddit-ov-section">
        <h3 className="reddit-ov-label">Community</h3>
        <p className="reddit-ov-sub reddit-ov-sub--sm">One subreddit per niche.</p>

        {/* Selected subreddit */}
        {activeSubreddit ? (
          <div className="reddit-selected-wrap">
            <span className="reddit-subreddit-tag">
              r/{activeSubreddit}
            </span>
            {confirmingChange ? (
              <>
                <span className="reddit-change-confirm-text">All collected posts will be lost. Continue?</span>
                <button
                  className="reddit-change-confirm-yes"
                  onClick={() => { setConfirmingChange(false); clearSubreddit() }}
                >
                  Yes, change
                </button>
                <button
                  className="reddit-change-confirm-no"
                  onClick={() => setConfirmingChange(false)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                className="reddit-change-btn"
                onClick={() => setConfirmingChange(true)}
                disabled={isCollecting}
              >
                Change
              </button>
            )}
          </div>
        ) : (
          /* Picker */
          <div className="reddit-picker-wrap" ref={pickerRef}>
            <div className="reddit-picker-input-row">
              <span className="reddit-subreddit-prefix">r/</span>
              <input
                ref={searchRef}
                className="reddit-subreddit-input"
                value={searchQuery}
                onChange={e => { setSearchQuery(e.target.value); setPickerOpen(true) }}
                onFocus={() => setPickerOpen(true)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && query) selectSubreddit(query)
                  if (e.key === 'Escape') setPickerOpen(false)
                }}
                placeholder="Search subreddits…"
                autoComplete="off"
              />
            </div>

            {pickerOpen && (
              <div className="reddit-picker-dropdown">
                {!isSearching && (
                  <p className="reddit-picker-section-label">Popular communities</p>
                )}
                {searchLoading && (
                  <p className="reddit-picker-empty">Searching…</p>
                )}
                {!searchLoading && displayItems.map(s => (
                  <button
                    key={s.name}
                    className="reddit-picker-item"
                    onClick={() => selectSubreddit(s.name)}
                  >
                    <span className="reddit-picker-name">r/{s.name}</span>
                    <span className="reddit-picker-desc">
                      {s.description || ''}
                    </span>
                    {s.subscribers != null && s.subscribers > 0 && (
                      <span className="reddit-picker-cat">{fmtSubscribers(s.subscribers)}</span>
                    )}
                  </button>
                ))}
                {showCustom && (
                  <button
                    className="reddit-picker-item reddit-picker-item--custom"
                    onClick={() => selectSubreddit(query)}
                  >
                    <span className="reddit-picker-name">r/{query}</span>
                    <span className="reddit-picker-desc">Use this subreddit</span>
                  </button>
                )}
                {!searchLoading && isSearching && displayItems.length === 0 && !showCustom && (
                  <p className="reddit-picker-empty">No results. Try a different term.</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {activeSubreddit && (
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

      {!activeSubreddit && (
        <div className="reddit-ov-empty">
          <p>Search and select a community above to get started.</p>
        </div>
      )}

      {/* ── Scraped Posts ── */}
      <div className="reddit-ov-section reddit-ov-section--posts">
        <div className="reddit-progress-header">
          <h2 className="reddit-ov-heading">Scraped Posts</h2>
          {count > 0 && <span className="reddit-progress-count">{count.toLocaleString()} posts</span>}
        </div>

        {posts.length === 0 && !postsLoading && (
          <div className="reddit-ov-empty">
            <p>No posts collected yet. Add communities above and start collecting.</p>
          </div>
        )}

        {postsLoading && posts.length === 0 && (
          <div className="reddit-posts-loading">Loading posts…</div>
        )}

        {posts.length > 0 && (
          <>
            <p className="reddit-posts-meta">
              Showing {posts.length.toLocaleString()} of {postsTotal.toLocaleString()} · sorted by score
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
      </div>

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
