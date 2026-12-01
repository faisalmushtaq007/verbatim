// Clinical stub for ../../granolaIpc.ts: the Granola channels answer "nothing to import" (FR-002).
import { ipcMain } from 'electron'
import type * as Real from '../../granolaIpc'
import type { GranolaStatus } from '../../../shared/granola'

const OFF: GranolaStatus = { source: null, connected: false, notice: null, hasKey: false, phase: 'idle', recent: [], retryAt: null, cancelled: false, available: null, result: null, error: null }
const CHANNELS = ['connect', 'disconnect', 'import-connected', 'cancel-connect', 'cancel', 'dismiss', 'list', 'remove', 'api', 'csv']

export const hookGranola: typeof Real.hookGranola = () => {
  ipcMain.handle('granola:offer', () => false)
  ipcMain.handle('granola:status', () => OFF)
  for (const c of CHANNELS) ipcMain.handle('granola:' + c, () => undefined)
}
