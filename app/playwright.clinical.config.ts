import { defineConfig } from '@playwright/test'
import base from './playwright.config'

// The clinical edition's e2e (specs/001-offline-lockdown): run on a VERBATIM_EDITION=clinical build (pnpm e2e:clinical)
export default defineConfig({ ...base, testDir: 'e2e/clinical', testIgnore: [] })
