import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../src/renderer/src/App'
import { MacLaunch } from '../src/renderer/src/components/BootScreen'
import { MARK, MARK_FIT } from '../src/shared/logo'
import { BOOT } from '../src/shared/onboarding'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

function startup(platform: string, elapsed: number) {
  vi.stubGlobal('window', { innerWidth: 1100, verbatim: { platform } })
  vi.spyOn(performance, 'now').mockReturnValue(elapsed)
  return renderToStaticMarkup(createElement(App))
}



it('positions the mark at 49% and gates the handoff on both accessibility preferences', () => {
  const css = readFileSync(new URL('../src/renderer/src/setup.css', import.meta.url), 'utf8')
  expect(css).toMatch(/\.mac-launch-mark \{[^}]*translate:0 -1vh/)
  expect(css).toMatch(/@media \(prefers-reduced-transparency:reduce\)\s*\{\s*\.mac-launch,[^{]+\{ background:var\(--bg\)/)
  expect(css).toMatch(/@media \(prefers-reduced-motion:no-preference\) and \(prefers-reduced-transparency:no-preference\)\s*\{\s*\.mac-launch:not\(\[data-active\]\) \{[^}]+\}\s*\.mac-launch:not\(\[data-active\]\) \+ \.app-shell \{ transition:opacity var\(--dur-base\)/)
})
