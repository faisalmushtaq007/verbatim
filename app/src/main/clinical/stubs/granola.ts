// Clinical stub for ../../granola.ts: no Granola import (FR-002).
import type * as Real from '../../granola'

export type GranolaItem = Real.GranolaItem
export const granolaUsed: typeof Real.granolaUsed = () => false
export const granolaDocumentId: typeof Real.granolaDocumentId = (id) => id
export const granolaCsv: typeof Real.granolaCsv = () => []
export const granolaApi: typeof Real.granolaApi = () => { throw new Error('Granola import is not part of this build') }
