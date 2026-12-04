/// <reference types="vite/client" />
import type { VerbatimApi } from '../../shared/types'

declare global {
  interface Window { verbatim: VerbatimApi }
}
