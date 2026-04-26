import { createContext, useContext } from 'react'

interface RedditConfig {
  subreddits: string[]
}

interface FeatureContextValue {
  token: string | null
  nicheId: string | null
  platformConfig: RedditConfig | null
}

export const FeatureContext = createContext<FeatureContextValue>({
  token: null,
  nicheId: null,
  platformConfig: null,
})

export function useFeatureContext(): FeatureContextValue {
  return useContext(FeatureContext)
}
