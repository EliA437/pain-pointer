import type { ComponentType } from 'react'

export interface Feature {
  id: string
  label: string
  Component: ComponentType
}
