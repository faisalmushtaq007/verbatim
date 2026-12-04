import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AI_APP_ARG, startArgs, startReason } from '../src/main/startReason'

const env = {}

describe('why Verbatim started (#147)', () => {
  it('is an AI app when its verbatim-mcp says so', () => {
    expect(startReason({ argv: ['Verbatim.exe', '--hidden', AI_APP_ARG], env })).toBe('ai-app')
    expect(startReason({ argv: ['Verbatim'], env: { VERBATIM_STARTED_BY: 'ai-app' } })).toBe('ai-app')
  })
  it('is an AI app when an older verbatim-mcp started it with only --hidden (Linux can see the parent)', () => {
    expect(startReason({ argv: ['verbatim', '--hidden'], env, parent: 'verbatim-mcp' })).toBe('ai-app')
    expect(startReason({ argv: ['Verbatim.exe', '--hidden'], env, parent: 'verbatim-mcp.exe' })).toBe('ai-app')
  })
  it('is login for the login item (--hidden on Windows and Linux, the Mac says so itself)', () => {
    expect(startReason({ argv: ['Verbatim.exe', '--hidden'], env })).toBe('login')
    expect(startReason({ argv: ['Verbatim'], env, openedAtLogin: true })).toBe('login')
    expect(startReason({ argv: ['verbatim', '--hidden'], env, parent: 'systemd' })).toBe('login')
  })
  it('is an update when the installer opens it again', () => {
    expect(startReason({ argv: ['Verbatim.exe', '--updated'], env })).toBe('update')
  })
  it('is the person otherwise (a shortcut, the Start menu, a notification clicked after quitting)', () => {
    expect(startReason({ argv: ['Verbatim.exe'], env })).toBe('user')
    expect(startReason({ argv: ['Verbatim.exe', '--allow-file-access-from-files'], env })).toBe('user')
  })
  it('logs the switches it was given, never a path', () => {
    expect(startArgs(['C:\\Users\\sam\\AppData\\Local\\Programs\\verbatim\\Verbatim.exe', '--hidden', AI_APP_ARG, 'C:\\Users\\sam\\file.txt', '--x=/home/sam/a'])).toBe(`--hidden ${AI_APP_ARG} --x`)
    expect(startArgs(['Verbatim'])).toBe('none')
  })
})
