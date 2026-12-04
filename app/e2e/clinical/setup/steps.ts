// Shared steps for Verbatim's first-run setup e2e (specs/006-installer-first-run). A fresh profile in fake mode.
import { expect, type Page } from '@playwright/test'
import { launch } from '../harness'

export const fresh = (env: Record<string, string> = {}, userData?: string) =>
  launch({ VERBATIM_FAKE_SETUP: 'fresh', ...env }, { home: false, userData })

export const status = (page: Page, step: string) => page.getByTestId(`setup-nav-${step}`)

/** keystore, permissions and models: each checks itself as it is reached, and passes */
export async function throughModels(page: Page) {
  await expect(page.getByTestId('clinical-setup')).toBeVisible({ timeout: 30_000 })
  for (const step of ['keystore', 'permissions', 'models'] as const) await expect(status(page, step)).toHaveAttribute('data-status', 'passed', { timeout: 60_000 })
}

export async function setName(page: Page, name = 'Dr Jane Citizen') {
  await expect(page.getByTestId('clinical-setup')).toHaveAttribute('data-step', 'name', { timeout: 10_000 })
  await page.getByTestId('setup-name').fill(name)
  await page.getByTestId('save-name').click()
  await expect(status(page, 'name')).toHaveAttribute('data-status', 'passed')
}

export async function confirmPolicy(page: Page) {
  await expect(page.getByTestId('clinical-setup')).toHaveAttribute('data-step', 'policy', { timeout: 10_000 })
  await page.getByTestId('check-policy').click()
  await expect(status(page, 'policy')).toHaveAttribute('data-status', 'passed')
}
