// Clinical stub for ../../companion/ipc.ts: Settings → iPhone channels answer "not running".
import { ipcMain } from 'electron'
import type * as Real from '../../companion/ipc'

export const hookCompanion: typeof Real.hookCompanion = () => {
  ipcMain.handle('companion:open-network-settings', () => {})
  ipcMain.handle('companion:status', () => null)
  ipcMain.handle('companion:start-pairing', () => ({ ok: false, status: null }))
  ipcMain.handle('companion:cancel-pairing', () => null)
  ipcMain.handle('companion:unpair', () => null)
}
