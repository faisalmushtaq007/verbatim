import { defineConfig } from '@playwright/test'

// Verbatim runs hidden during tests so it never pops up or takes focus; VERBATIM_BACKGROUND=0 to watch
process.env.VERBATIM_BACKGROUND ??= '1'
// tests read the English text, whatever this computer's language
process.env.VERBATIM_SYSTEM_LANGUAGES ??= 'en-US'
// Runs happen where it's about midday, so none crosses midnight: "today" in the app and in the test is the same day.
// Etc/GMT+N is UTC-N (the sign is flipped), with no daylight saving. Set once here; the workers and the app inherit it.
const toNoon = 12 - new Date().getUTCHours()
process.env.TZ ??= `Etc/GMT${toNoon > 0 ? '-' : '+'}${Math.abs(toNoon)}`

// Verbatim's e2e (pnpm e2e:clinical). CI machines are slower: a test that only passes on its second try is reported
// as flaky, not hidden
export default defineConfig({
  testDir: 'e2e/clinical', timeout: 60_000, retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['dot']] : 'list',
})
