import { useCallback, useEffect, useMemo, useState } from 'react'
import Globe from 'react-globe.gl'
import { API_BASE } from '../../constants'
import { useFeatureContext } from '../FeatureContext'
import './GeoGlobe.css'

type RangeKey = 'week' | 'month' | 'year'

interface GeoPoint {
  location_code: string
  location_name: string
  country_code: string
  granularity: 'city' | 'country'
  confidence: number
  lat: number
  lng: number
  count: number
  label: string
}

interface GeoResponse {
  range: RangeKey
  pain_point: string
  pain_points: string[]
  points: GeoPoint[]
  matched_posts: number
  unmatched_posts: number
}

const RANGE_LABELS: Record<RangeKey, string> = {
  week: 'Past Week',
  month: 'Past Month',
  year: 'Past Year',
}

export function GeoGlobe() {
  const { token, nicheId } = useFeatureContext()
  const [range, setRange] = useState<RangeKey>('year')
  const [painPoint, setPainPoint] = useState('')
  const [data, setData] = useState<GeoResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [globeWidth, setGlobeWidth] = useState<number>(920)

  useEffect(() => {
    const onResize = () => {
      const candidate = Math.min(1100, Math.max(560, window.innerWidth - 120))
      setGlobeWidth(candidate)
    }
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const fetchGeo = useCallback(async (nextRange: RangeKey, nextPainPoint?: string) => {
    if (!token || !nicheId) return
    setLoading(true)
    setError(null)
    try {
      const resp = await fetch(`${API_BASE}/features/reddit/geo-distribution`, {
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
    void fetchGeo(range)
  }, [token, nicheId, range, fetchGeo])

  const maxCount = useMemo(() => Math.max(...(data?.points ?? []).map(p => p.count), 1), [data])
  const topPoints = useMemo(() => (data?.points ?? []).slice(0, 8), [data])

  if (!token) {
    return <div className="gg-empty">Sign in to view geo distribution.</div>
  }

  return (
    <div className="gg">
      <div className="gg-header">
        <div>
          <h2 className="gg-title">Geo Globe</h2>
          <p className="gg-sub">Interactive 3D map of where posts mentioning your selected pain point appear.</p>
        </div>
        <div className="gg-range-tabs">
          {(['week', 'month', 'year'] as RangeKey[]).map(r => (
            <button
              key={r}
              className={`gg-range-btn ${range === r ? 'gg-range-btn--active' : ''}`}
              onClick={() => setRange(r)}
              disabled={loading}
            >
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      </div>

      {data?.pain_points?.length ? (
        <div className="gg-controls">
          <label className="gg-label" htmlFor="geo-pain-point-select">Pain Point</label>
          <select
            id="geo-pain-point-select"
            className="gg-select"
            value={painPoint}
            onChange={e => {
              const next = e.target.value
              setPainPoint(next)
              void fetchGeo(range, next)
            }}
            disabled={loading}
          >
            {data.pain_points.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <span className="gg-meta">
            {data.matched_posts.toLocaleString()} geolocated · {data.unmatched_posts.toLocaleString()} unknown
          </span>
        </div>
      ) : null}

      {loading && <div className="gg-loading">Loading globe data…</div>}
      {error && <div className="gg-error">{error}</div>}

      {!loading && !error && data && (
        <div className="gg-body">
          <div className="gg-globe-wrap">
            <Globe
              width={globeWidth}
              height={520}
              globeImageUrl="//unpkg.com/three-globe/example/img/earth-blue-marble.jpg"
              bumpImageUrl="//unpkg.com/three-globe/example/img/earth-topology.png"
              backgroundColor="rgba(0,0,0,0)"
              pointsData={data.points}
              pointLat={(d: object) => (d as GeoPoint).lat}
              pointLng={(d: object) => (d as GeoPoint).lng}
              pointLabel={(d: object) => (d as GeoPoint).label}
              pointAltitude={(d: object) => 0.04 + (((d as GeoPoint).count / maxCount) * 0.24)}
              pointRadius={(d: object) => 0.28 + (((d as GeoPoint).count / maxCount) * 0.58)}
              pointColor={() => '#ff6a2b'}
            />
          </div>
          <div className="gg-top-list">
            <h3 className="gg-top-title">Top Locations</h3>
            {topPoints.length ? topPoints.map((p, i) => (
              <div key={`${p.location_code}-${i}`} className="gg-top-item">
                <span className="gg-top-rank">#{i + 1}</span>
                <span className="gg-top-country">{p.location_name}</span>
                <span className="gg-top-count">
                  {p.count.toLocaleString()} posts · {p.granularity}
                </span>
              </div>
            )) : (
              <p className="gg-empty-small">No geolocation matches found for this pain point and window.</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
