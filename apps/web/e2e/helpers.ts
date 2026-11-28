// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, type Browser, type Page } from '@playwright/test'
import * as OTPAuth from 'otpauth'

export const PASSWORD = 'correct horse battery'
export const STATE = {
  sara: 'test-results/.auth/sara.json',
  alex: 'test-results/.auth/alex.json',
}

export function totp(secret: string, offsetSteps = 0): string {
  return OTPAuth.TOTP.generate({
    secret: OTPAuth.Secret.fromBase32(secret),
    timestamp: Date.now() + offsetSteps * 30_000,
  })
}

export function unique(prefix: string): string {
  return `${prefix} ${Math.random().toString(36).slice(2, 7)}`
}

export async function signedInPage(browser: Browser, who: keyof typeof STATE, project: string) {
  const { devices } = await import('@playwright/test')
  const device = project === 'android' ? devices['Pixel 7'] : devices['iPhone 15']
  const context = await browser.newContext({
    ...device,
    baseURL: 'http://localhost:3100',
    storageState: STATE[who],
  })
  const page = await context.newPage()
  return { context, page }
}

/** Creates a page from Home and returns its URL. */
export async function newPage(page: Page, title: string): Promise<string> {
  await page.goto('/')
  await page.getByRole('button', { name: 'New page' }).click()
  await expect(page).toHaveURL(/\/p\//)
  await page.getByLabel('Page title').fill(title)
  return page.url()
}

export async function waitForSynced(page: Page) {
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-state', 'synced', {
    timeout: 15_000,
  })
}
