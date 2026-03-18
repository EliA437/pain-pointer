import { useState, useEffect, useRef, useCallback } from 'react'
import { API_BASE } from '../../constants'
import { useFeatureContext } from '../FeatureContext'
import './PainAnalysis.css'

interface PainPoint {
  pain_point: string
  severity: number
  count: number
  category: string
  example_title: string
}

interface AnalysisData {
  status: 'none' | 'running' | 'complete'
  total_posts: number
  analyzed_posts: number
  results: PainPoint[]
}

const SEV_COLORS: Record<string, string> = {
  low:      '#48c78e',
  medium:   '#f0c060',
  high:     '#ff7f50',
  critical: '#e05b5b',
}

function sevLevel(s: number) {
  if (s <= 3) return 'low'
  if (s <= 6) return 'medium'
  if (s <= 8) return 'high'
  return 'critical'
}

function sevColor(s: number) { return SEV_COLORS[sevLevel(s)] }

const CHART_TYPES = [
  { id: 'impact_bar',    label: 'Impact Ranking' },
  { id: 'scatter',       label: 'Frequency vs Severity' },
  { id: 'category_bar',  label: 'By Category' },
  { id: 'severity_dist', label: 'Severity Distribution' },
] as const

type SortKey   = 'impact' | 'severity' | 'count'
type ChartType = typeof CHART_TYPES[number]['id']

// ── SVG helpers ───────────────────────────────────────────────────────────────

const FONT = "'Inter', 'Segoe UI', sans-serif"
const TEXT  = 'var(--color-text)'
const MUTED = 'var(--color-muted)'
const GRID  = 'var(--color-border)'

function ImpactBarChart({ data }: { data: PainPoint[] }) {
  const top   = data.slice(0, 14)
  const max   = Math.max(...top.map(p => p.count * p.severity), 1)
  const ROW   = 30
  const LW    = 150
  const BW    = 200
  const PAD   = 8
  const W     = LW + BW + 50
  const H     = top.length * ROW + 20

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      {top.map((p, i) => {
        const score = p.count * p.severity
        const bw    = (score / max) * BW
        const y     = i * ROW + PAD
        const color = sevColor(p.severity)
        return (
          <g key={i}>
            <text x={LW - 6} y={y + 16} textAnchor="end" fontSize={10} fill={TEXT} fontFamily={FONT}
              style={{ textOverflow: 'ellipsis' }}>
              {p.pain_point.length > 20 ? p.pain_point.slice(0, 19) + '…' : p.pain_point}
            </text>
            <rect x={LW} y={y + 2} width={bw} height={20} fill={color} rx={3} opacity={0.85} />
            <text x={LW + bw + 4} y={y + 16} fontSize={9} fill={MUTED} fontFamily={FONT}>
              {score.toFixed(0)}
            </text>
          </g>
        )
      })}
      <text x={LW} y={H - 2} fontSize={9} fill={MUTED} fontFamily={FONT}>
        Impact Score (posts × severity) →
      </text>
    </svg>
  )
}

function ScatterChart({ data }: { data: PainPoint[] }) {
  const PL = 36, PR = 16, PT = 16, PB = 32
  const W = 380, H = 280
  const IW = W - PL - PR
  const IH = H - PT - PB

  const maxCount = Math.max(...data.map(p => p.count), 1)
  const labeled  = [...data].sort((a, b) => b.count * b.severity - a.count * a.severity).slice(0, 8)

  const cx = (p: PainPoint) => PL + (p.count / maxCount) * IW
  const cy = (p: PainPoint) => PT + IH - ((p.severity - 1) / 9) * IH
  const r  = (p: PainPoint) => Math.max(4, Math.min(14, p.count * 0.6))

  const gridYs = [2, 4, 6, 8, 10]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      {gridYs.map(v => {
        const y = PT + IH - ((v - 1) / 9) * IH
        return (
          <g key={v}>
            <line x1={PL} y1={y} x2={PL + IW} y2={y} stroke={GRID} strokeWidth={0.8} />
            <text x={PL - 4} y={y + 4} textAnchor="end" fontSize={9} fill={MUTED} fontFamily={FONT}>{v}</text>
          </g>
        )
      })}
      <line x1={PL} y1={PT} x2={PL} y2={PT + IH} stroke={GRID} strokeWidth={0.8} />
      <line x1={PL} y1={PT + IH} x2={PL + IW} y2={PT + IH} stroke={GRID} strokeWidth={0.8} />

      {data.map((p, i) => (
        <circle key={i} cx={cx(p)} cy={cy(p)} r={r(p)}
          fill={sevColor(p.severity)} opacity={0.75}
          stroke="white" strokeWidth={0.5} />
      ))}

      {labeled.map((p, i) => (
        <text key={i} x={cx(p) + r(p) + 3} y={cy(p) + 4} fontSize={8} fill={TEXT} fontFamily={FONT}>
          {p.pain_point.length > 18 ? p.pain_point.slice(0, 17) + '…' : p.pain_point}
        </text>
      ))}

      <text x={PL + IW / 2} y={H - 4} textAnchor="middle" fontSize={9} fill={MUTED} fontFamily={FONT}>
        Frequency (posts) →
      </text>
      <text x={10} y={PT + IH / 2} textAnchor="middle" fontSize={9} fill={MUTED} fontFamily={FONT}
        transform={`rotate(-90, 10, ${PT + IH / 2})`}>
        Severity →
      </text>
    </svg>
  )
}

function CategoryBarChart({ data }: { data: PainPoint[] }) {
  const cats: Record<string, { count: number; sevSum: number }> = {}
  for (const p of data) {
    const c = p.category || 'Other'
    if (!cats[c]) cats[c] = { count: 0, sevSum: 0 }
    cats[c].count  += p.count
    cats[c].sevSum += p.severity * p.count
  }
  const entries = Object.entries(cats).sort((a, b) => b[1].count - a[1].count)
  const maxCount = Math.max(...entries.map(e => e[1].count), 1)

  const PL = 16, PR = 16, PT = 16, PB = 60
  const W = 380, H = 260
  const IW = W - PL - PR
  const IH = H - PT - PB
  const bw = Math.min(50, IW / entries.length - 8)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      {[0.25, 0.5, 0.75, 1].map(f => {
        const y = PT + IH - f * IH
        return (
          <g key={f}>
            <line x1={PL} y1={y} x2={W - PR} y2={y} stroke={GRID} strokeWidth={0.8} />
          </g>
        )
      })}
      <line x1={PL} y1={PT + IH} x2={W - PR} y2={PT + IH} stroke={GRID} strokeWidth={0.8} />

      {entries.map(([cat, { count, sevSum }], i) => {
        const avgSev = sevSum / count
        const x  = PL + (i / entries.length) * IW + (IW / entries.length - bw) / 2
        const bh = (count / maxCount) * IH
        const y  = PT + IH - bh
        return (
          <g key={cat}>
            <rect x={x} y={y} width={bw} height={bh} fill={sevColor(avgSev)} rx={3} opacity={0.85} />
            <text x={x + bw / 2} y={y - 4} textAnchor="middle" fontSize={9} fill={MUTED} fontFamily={FONT}>
              {count}
            </text>
            <text x={x + bw / 2} y={PT + IH + 12} textAnchor="middle" fontSize={8.5} fill={TEXT}
              fontFamily={FONT} transform={`rotate(-30, ${x + bw / 2}, ${PT + IH + 12})`}>
              {cat.length > 12 ? cat.slice(0, 11) + '…' : cat}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function SeverityDistChart({ data }: { data: PainPoint[] }) {
  const counts: Record<number, number> = {}
  for (let i = 1; i <= 10; i++) counts[i] = 0
  for (const p of data) counts[Math.min(10, Math.max(1, Math.round(p.severity)))]++

  const xs     = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  const maxVal = Math.max(...xs.map(x => counts[x]), 1)

  const PL = 28, PR = 16, PT = 16, PB = 28
  const W  = 380, H = 220
  const IW = W - PL - PR
  const IH = H - PT - PB
  const bw = IW / 10 - 4

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      {[0.5, 1].map(f => {
        const y = PT + IH - f * IH
        return <line key={f} x1={PL} y1={y} x2={W - PR} y2={y} stroke={GRID} strokeWidth={0.8} />
      })}
      <line x1={PL} y1={PT + IH} x2={W - PR} y2={PT + IH} stroke={GRID} strokeWidth={0.8} />

      {xs.map(x => {
        const val  = counts[x]
        const bh   = (val / maxVal) * IH
        const xPos = PL + ((x - 1) / 10) * IW + 2
        const y    = PT + IH - bh
        return (
          <g key={x}>
            <rect x={xPos} y={y} width={bw} height={bh} fill={sevColor(x)} rx={3} opacity={0.85} />
            {val > 0 && (
              <text x={xPos + bw / 2} y={y - 4} textAnchor="middle" fontSize={9} fill={MUTED} fontFamily={FONT}>
                {val}
              </text>
            )}
            <text x={xPos + bw / 2} y={PT + IH + 14} textAnchor="middle" fontSize={9.5} fill={TEXT} fontFamily={FONT}>
              {x}
            </text>
          </g>
        )
      })}

      <text x={PL + IW / 2} y={H - 2} textAnchor="middle" fontSize={9} fill={MUTED} fontFamily={FONT}>
        Severity Score →
      </text>
    </svg>
  )
}

// ── Graph panel ───────────────────────────────────────────────────────────────

function GraphPanel({ data }: { data: PainPoint[] }) {
  const [chartType, setChartType] = useState<ChartType>('impact_bar')

  return (
    <div className="graph-panel">
      <div className="graph-panel-header">
        <h3 className="graph-panel-title">Visualize</h3>
      </div>

      <div className="graph-type-tabs">
        {CHART_TYPES.map(ct => (
          <button
            key={ct.id}
            className={`graph-type-tab ${chartType === ct.id ? 'graph-type-tab--active' : ''}`}
            onClick={() => setChartType(ct.id)}
          >
            {ct.label}
          </button>
        ))}
      </div>

      <div className="graph-body">
        {chartType === 'impact_bar'   && <ImpactBarChart   data={data} />}
        {chartType === 'scatter'      && <ScatterChart      data={data} />}
        {chartType === 'category_bar' && <CategoryBarChart  data={data} />}
        {chartType === 'severity_dist'&& <SeverityDistChart data={data} />}
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function ViewLastMonthsTrends() {
  const { token, nicheId } = useFeatureContext()

  const [analysis, setAnalysis]   = useState<AnalysisData | null>(null)
  const [loading,  setLoading]    = useState(true)
  const [isRunning, setIsRunning] = useState(false)
  const [error,    setError]      = useState<string | null>(null)
  const [sortBy,   setSortBy]     = useState<SortKey>('impact')
  const [progress, setProgress]   = useState({ batch: 0, total: 1, analyzed: 0, total_posts: 0 })

  const abortRef = useRef(false)

  useEffect(() => {
    if (!token || !nicheId) { setLoading(false); return }
    fetch(`${API_BASE}/features/reddit/pain-analysis?niche_id=${encodeURIComponent(nicheId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.ok ? r.json() : null)
      .then((d: AnalysisData | null) => { if (d) setAnalysis(d) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [token, nicheId])

  const fetchBatch = useCallback(async (batch: number, reset: boolean) => {
    const TIMEOUT_MS = 60_000
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
      try {
        const resp = await fetch(`${API_BASE}/features/reddit/analyze-pain-points-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token!}` },
          body: JSON.stringify({ niche_id: nicheId, batch, reset }),
          signal: controller.signal,
        })
        clearTimeout(timer)
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }))
          throw new Error((err as { error?: string }).error ?? `HTTP ${resp.status}`)
        }
        return await resp.json()
      } catch (e) {
        clearTimeout(timer)
        const isTimeout = e instanceof Error && e.name === 'AbortError'
        if (attempt < 2) { await new Promise(r => setTimeout(r, isTimeout ? 2000 : 1000)); continue }
        throw isTimeout ? new Error(`Batch ${batch} timed out`) : e
      }
    }
    throw new Error('Unreachable')
  }, [token, nicheId])

  const runAnalysis = useCallback(async () => {
    if (!token || !nicheId || isRunning) return
    abortRef.current = false
    setIsRunning(true)
    setError(null)
    setAnalysis(null)
    try {
      let batch = 0, done = false
      while (!done && !abortRef.current) {
        const data = await fetchBatch(batch, batch === 0)
        if (data.error) throw new Error(data.error)
        setProgress({ batch: data.batch + 1, total: data.total_batches, analyzed: data.analyzed_posts, total_posts: data.total_posts })
        done = data.done
        if (!done) { batch++; await new Promise(r => setTimeout(r, 300)) }
      }
      if (!abortRef.current) {
        const r = await fetch(`${API_BASE}/features/reddit/pain-analysis?niche_id=${encodeURIComponent(nicheId)}`, { headers: { Authorization: `Bearer ${token}` } })
        if (r.ok) setAnalysis(await r.json())
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setIsRunning(false)
    }
  }, [token, nicheId, isRunning, fetchBatch])

  const stopAnalysis = () => { abortRef.current = true; setIsRunning(false) }

  const sorted = [...(analysis?.results ?? [])].sort((a, b) => {
    if (sortBy === 'severity') return b.severity - a.severity
    if (sortBy === 'count')    return b.count - a.count
    return b.count * b.severity - a.count * a.severity
  })

  const maxCount = Math.max(...sorted.map(p => p.count), 1)
  const pct = isRunning && progress.total_posts > 0
    ? Math.round((progress.analyzed / progress.total_posts) * 100) : 0

  if (loading)  return <div className="pain-analysis"><div className="pain-analysis-spinner" /></div>
  if (!token)   return <div className="pain-analysis"><div className="pain-analysis-empty">Sign in to view your analysis.</div></div>

  return (
    <div className="pain-analysis">
      <div className="pain-analysis-header">
        <div>
          <h2 className="pain-analysis-title">Past Pain Point Trends</h2>
          <p className="pain-analysis-subtitle">AI analysis of your collected Reddit posts, ranked by impact.</p>
        </div>
        {isRunning ? (
          <button className="pain-analysis-btn pain-analysis-btn--stop" onClick={stopAnalysis}>Stop</button>
        ) : (
          <button className="pain-analysis-btn" onClick={runAnalysis}>
            <SparklesIcon />
            {sorted.length > 0 ? 'Re-analyze' : 'Generate Analysis'}
          </button>
        )}
      </div>

      {isRunning && (
        <div className="pain-analysis-progress">
          <div className="pain-analysis-progress-row">
            <span className="pain-analysis-progress-label">Batch {progress.batch} / {progress.total} — analyzing…</span>
            <span className="pain-analysis-progress-count">{progress.analyzed.toLocaleString()} / {progress.total_posts.toLocaleString()} posts</span>
          </div>
          <div className="pain-analysis-bar-track"><div className="pain-analysis-bar-fill" style={{ width: `${pct}%` }} /></div>
          <p className="pain-analysis-progress-pct">{pct}% complete</p>
        </div>
      )}

      {error && <p className="pain-analysis-error">{error}</p>}

      {sorted.length > 0 && (
        <>
          <div className="pain-analysis-controls">
            <span className="pain-analysis-found">{sorted.length} pain points · {(analysis?.analyzed_posts ?? 0).toLocaleString()} posts analyzed</span>
            <div className="pain-analysis-sort">
              <span className="pain-analysis-sort-label">Sort:</span>
              {(['impact', 'severity', 'count'] as SortKey[]).map(s => (
                <button key={s} className={`pain-analysis-sort-btn ${sortBy === s ? 'pain-analysis-sort-btn--active' : ''}`} onClick={() => setSortBy(s)}>
                  {s === 'impact' ? 'Impact' : s === 'severity' ? 'Severity' : 'Frequency'}
                </button>
              ))}
            </div>
          </div>

          <div className="pain-analysis-columns">
            <div className="pain-analysis-panel">
              <div className="pain-analysis-panel-header">Pain Points</div>
              <div className="pain-analysis-list-scroll">
                {sorted.map((point, i) => {
                  const color  = sevColor(point.severity)
                  const barPct = Math.round((point.count / maxCount) * 100)
                  return (
                    <div key={i} className="pain-point-card">
                      <div className="pain-point-rank">#{i + 1}</div>
                      <div className="pain-point-body">
                        <div className="pain-point-top">
                          <span className="pain-point-name">{point.pain_point}</span>
                          <div className="pain-point-badges">
                            <span className="pain-point-severity-badge" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color, borderColor: `color-mix(in srgb, ${color} 40%, transparent)` }}>
                              {point.severity}/10
                            </span>
                            <span className="pain-point-category">{point.category}</span>
                          </div>
                        </div>
                        <div className="pain-point-bar-row">
                          <div className="pain-point-bar-track">
                            <div className="pain-point-bar-fill" style={{ width: `${barPct}%`, background: color }} />
                          </div>
                          <span className="pain-point-count">{point.count.toLocaleString()} posts</span>
                        </div>
                        {point.example_title && <p className="pain-point-example">"{point.example_title}"</p>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <GraphPanel data={sorted} />
          </div>
        </>
      )}

      {!isRunning && !sorted.length && (
        <div className="pain-analysis-empty">
          <p>No analysis yet. Click <strong>Generate Analysis</strong> to start.</p>
          <p className="pain-analysis-empty-sub">Make sure you've collected Reddit posts first.</p>
        </div>
      )}
    </div>
  )
}

function SparklesIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z" />
      <path d="M19 3l.5 1.5L21 5l-1.5.5L19 7l-.5-1.5L17 5l1.5-.5z" />
      <path d="M5 17l.5 1.5L7 19l-1.5.5L5 21l-.5-1.5L3 19l1.5-.5z" />
    </svg>
  )
}
