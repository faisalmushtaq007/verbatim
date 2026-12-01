// Clinical stub for ../../mcp/index.ts: no access for other AI apps, no socket or pipe (FR-002).
import { ipcMain } from 'electron'
import type * as Real from '../../mcp'
import type { McpStatus } from '../../../shared/types'

const OFF: McpStatus = { enabled: false, changes: false, clients: [], command: '' }
export const mcpHelperPath: typeof Real.mcpHelperPath = () => ''
export const hookMcp: typeof Real.hookMcp = async () => {
  ipcMain.handle('mcp:status', () => OFF)
  ipcMain.handle('mcp:set', () => OFF)
  ipcMain.handle('mcp:set-changes', () => OFF)
  return { close: async () => {} }
}
