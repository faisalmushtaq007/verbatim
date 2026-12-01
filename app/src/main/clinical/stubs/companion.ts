// Clinical stub for ../../companion/index.ts: no iPhone pairing, no listening socket, no Bonjour (FR-002).
import type * as Real from '../../companion'

export type { CompanionStatus } from '../../../shared/companion'
export type CompanionDeps = Real.CompanionDeps
export type Companion = Real.Companion
export const createCompanion: typeof Real.createCompanion = async () => { throw new Error('The phone companion is not part of this build') }
