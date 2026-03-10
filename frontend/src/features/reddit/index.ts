import type { Feature } from '../types'
import { ViewTopTheme } from './ViewTopTheme'
import { ViewLastMonthsTrends } from './PastPainPointTrendAnalyzer'

export const redditFeatures: Feature[] = [
  {
    id: 'reddit.view-top-theme',
    label: 'View Top Theme of the Day',
    Component: ViewTopTheme,
  },
  {
    id: 'reddit.view-last-months-trends',
    label: 'Past Pain Point Trend Analyzer',
    Component: ViewLastMonthsTrends,
  },
]
