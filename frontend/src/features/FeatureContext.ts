import { createContext, useContext } from 'react'

interface FeatureContextValue {
  token: string | null
  nicheId: string | null
}

export const FeatureContext = createContext<FeatureContextValue>({
  token: null,
  nicheId: null,
})

export function useFeatureContext(): FeatureContextValue {
  return useContext(FeatureContext)
}
