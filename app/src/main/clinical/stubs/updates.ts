// Clinical stub for ../../updates.ts: no update checks; app updates come only from hospital IT (FR-003).
import { app, ipcMain } from 'electron'
import type * as Real from '../../updates'
import type { UpdateStatus } from '../../../shared/types'

export const updateCheckDue: typeof Real.updateCheckDue = () => false
export const updatesOn: typeof Real.updatesOn = () => false
export const isPreviewBuild: typeof Real.isPreviewBuild = () => false
export const finishQuit: typeof Real.finishQuit = () => { app.quit() }

/** Settings shows the version only (available: false), as upstream does in a build that never updates */
export const hookUpdates: typeof Real.hookUpdates = async () => {
  const status = (): UpdateStatus => ({ version: app.getVersion(), available: false, on: false, state: 'idle' })
  ipcMain.handle('updates:status', status)
  ipcMain.handle('updates:set', status)
  ipcMain.handle('updates:check', () => {})
  ipcMain.handle('updates:later', () => {})
  ipcMain.handle('updates:restart', () => false)
}
