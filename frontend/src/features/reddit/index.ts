import type { Feature } from '../types'
import { ViewTopTheme } from './ViewTopTheme'
import { GeoGlobe } from './GeoGlobe'
import { VisualizeOverTime } from './VisualizeOverTime'
import { ViewLastMonthsTrends } from './PastPainPointTrendAnalyzer'

export const redditFeatures: Feature[] = [
  {
    id: 'reddit.view-top-theme',
    label: 'View Top Theme of the Day',
    Component: ViewTopTheme,
  },
  {
    id: 'reddit.geo-globe',
    label: 'Geo Globe',
    Component: GeoGlobe,
  },
  {
    id: 'reddit.visualize-over-time',
    label: 'Visualize Over Time',
    Component: VisualizeOverTime,
  },
  {
    id: 'reddit.view-last-months-trends',
    label: 'Past Pain Point Trend Analyzer',
    Component: ViewLastMonthsTrends,
  },
]
