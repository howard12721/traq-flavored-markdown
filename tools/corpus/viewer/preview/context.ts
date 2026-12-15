import { createContext } from 'react'

import type { createPreviewStyles } from './styles.ts'

export const PreviewStyles = createContext<ReturnType<
  typeof createPreviewStyles
> | null>(null)
