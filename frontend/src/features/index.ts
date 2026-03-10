export type { Feature } from './types'
export { redditFeatures } from './reddit'
export { facebookFeatures } from './facebook'
export { instagramFeatures } from './instagram'
export { tiktokFeatures } from './tiktok'

import { redditFeatures } from './reddit'
import { facebookFeatures } from './facebook'
import { instagramFeatures } from './instagram'
import { tiktokFeatures } from './tiktok'
import type { Feature } from './types'

export const platformFeatures: Record<string, Feature[]> = {
  reddit: redditFeatures,
  facebook: facebookFeatures,
  instagram: instagramFeatures,
  tiktok: tiktokFeatures,
}
