import type { Feature } from '../types'
import { ViewTopTheme } from './ViewTopTheme'

export const redditFeatures: Feature[] = [
  {
    id: 'reddit.view-top-theme',
    label: 'View Top Theme of the Day',
    Component: ViewTopTheme,
  },
]
