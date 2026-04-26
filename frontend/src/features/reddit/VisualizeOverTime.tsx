import { useCallback, useEffect, useMemo, useState } from 'react'
import { API_BASE } from '../../constants'
import { useFeatureContext } from '../FeatureContext'
import './VisualizeOverTime.css'

type RangeKey = 'week' | 'month' | 'year'

interface SeriesPoint {
  x: string
  y: number
}

interface OverTimeResponse {
  range: RangeKey
  pain_point: string
  pain_points: string[]
  series: SeriesPoint[]
}

const RANGE_LABELS: Record<RangeKey, string> = {
  week: 'Past Week',
  month: 'Past Month',
  year: 'Past Year',
}

function formatXLabel(raw: string, range: RangeKey): string {
  if (range === 'year') {
    const [y, m] = raw.split('-').map(Number)
    return new Date(y, (m || 1) - 1, 1).toLocaleDateString(undefined, { month: 'short' })
  }
  const [y, m, d] = raw.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  return range === 'week'
    ? dt.toLocaleDateString(undefined, { weekday: 'short' })
    : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function OverTimeLineChart({ points, range }: { points: SeriesPoint[]; range: RangeKey }) {
  const W = 760
  const H = 300
  const PL = 46
  const PR = 16
  const PT = 12
  const PB = 42
  const IW = W - PL - PR
  const IH = H - PT - PB

  const maxY = Math.max(...points.map(p => p.y), 1)
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(maxY * t))
  const step = points.length > 1 ? IW / (points.length - 1) : 0

  const coords = points.map((p, i) => {
    const px = PL + i * step
    const py = PT + IH - (p.y / maxY) * IH
    return { label: p.x, value: p.y, px, py }
  })

  const path = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.px} ${p.py}`).join(' ')
  const area = `${path} L ${PL + IW} ${PT + IH} L ${PL} ${PT + IH} Z`

  const labelStep = range === 'year' ? 1 : Math.max(1, Math.floor(points.length / 8))

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="vot-chart-svg">
      {yTicks.map(v => {
        const y = PT + IH - (v / maxY) * IH
        return (
          <g key={v}>
            <line x1={PL} y1={y} x2={PL + IW} y2={y} className="vot-grid-line" />
            <text x={PL - 6} y={y + 4} textAnchor="end" className="vot-axis-text">{v}</text>
          </g>
        )
      })}

      <line x1={PL} y1={PT + IH} x2={PL + IW} y2={PT + IH} className="vot-axis-line" />

      <path d={area} className="vot-line-area" />
      <path d={path} className="vot-line-path" />

      {coords.map((p, i) => (
        <circle key={`${p.px}-${p.py}-${i}`} cx={p.px} cy={p.py} r={3.2} className="vot-dot" />
      ))}

      {coords.map((p, i) => {
        if (i % labelStep !== 0 && i !== coords.length - 1) return null
        return (
          <text key={`x-${i}`} x={p.px} y={PT + IH + 16} textAnchor="middle" className="vot-axis-text">
            {formatXLabel(p.label, range)}
          </text>
        )
      })}
    </svg>
  )
}

export function VisualizeOverTime() {
  const { token, nicheId } = useFeatureContext()

  const [range, setRange] = useState<RangeKey>('year')
  const [painPoint, setPainPoint] = useState('')
  const [data, setData] = useState<OverTimeResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchSeries = useCallback(async (nextRange: RangeKey, nextPainPoint?: string) => {
    if (!token || !nicheId) return
    setLoading(true)
    setError(null)
    try {
      const resp = await fetch(`${API_BASE}/features/reddit/painpoint-over-time`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          niche_id: nicheId,
          range: nextRange,
          pain_point: nextPainPoint ?? painPoint,
        }),
      })
      const json = await resp.json()
      if (!resp.ok) throw new Error(json.error ?? `HTTP ${resp.status}`)
      setData(json)
      if (!painPoint || nextPainPoint) setPainPoint(json.pain_point ?? '')
      else if (!painPoint && json.pain_point) setPainPoint(json.pain_point)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }, [token, nicheId, painPoint])

  useEffect(() => {
    if (!token || !nicheId) return
    void fetchSeries(range)
  }, [token, nicheId, range, fetchSeries])

  const points = useMemo(() => data?.series ?? [], [data])
  const totalMentions = useMemo(() => points.reduce((n, p) => n + p.y, 0), [points])

  if (!token) {
    return (
      <div className="vot">
        <div className="vot-empty">Sign in to visualize pain points over time.</div>
      </div>
    )
  }

  return (
    <div className="vot">
      <div className="vot-header">
        <div>
          <h2 className="vot-title">Visualize Over Time</h2>
          <p className="vot-sub">Line graph of how often a selected pain point appears over time.</p>
        </div>
        <div className="vot-range-tabs">
          {(['week', 'month', 'year'] as RangeKey[]).map(r => (
            <button
              key={r}
              className={`vot-range-btn ${range === r ? 'vot-range-btn--active' : ''}`}
              onClick={() => setRange(r)}
              disabled={loading}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {data?.pain_points?.length ? (
        <div className="vot-controls">
          <label className="vot-label" htmlFor="pain-point-select">Pain Point</label>
          <select
            id="pain-point-select"
            className="vot-select"
            value={painPoint}
            onChange={e => {
              const next = e.target.value
              setPainPoint(next)
              void fetchSeries(range, next)
            }}
            disabled={loading}
          >
            {data.pain_points.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <span className="vot-meta">{totalMentions.toLocaleString()} mentions in selected window</span>
        </div>
      ) : null}

      {loading && <div className="vot-loading">Loading line graph…</div>}
      {error && <div className="vot-error">{error}</div>}

      {!loading && !error && points.length > 0 && (
        <div className="vot-chart-wrap">
          <OverTimeLineChart points={points} range={range} />
          <p className="vot-axis-caption">
            X axis = time ({RANGE_LABELS[range]}), Y axis = number of posts mentioning "{painPoint || data?.pain_point}".
          </p>
        </div>
      )}
    </div>
  )
}
