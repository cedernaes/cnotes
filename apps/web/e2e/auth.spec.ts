// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'
import { PASSWORD, STATE, totp, unique } from './helpers'

test('a new household member signs in and sets up two-factor', async ({ page, browser }) => {
  // Sara adds the person through the API with her session.
  const sara = await browser.newContext({
    storageState: STATE.sara,
    baseURL: 'http://localhost:3100',
  })
  const username = unique('kid').replace(' ', '')
  const created = await sara.request.post('/api/auth/users', {
    data: { username, displayName: 'Kid', password: PASSWORD },
  })
  expect(created.ok()).toBe(true)
  await sara.close()

  await page.goto('/')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Continue' }).click()

  await expect(page.getByRole('heading', { name: 'Set up two-factor' })).toBeVisible()
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible()
  const secret = (await page.locator('p.font-mono').textContent())!.trim()
  await page.getByLabel(/6-digit code/).fill(totp(secret))
  await page.getByRole('button', { name: 'Confirm' }).click()

  await expect(page.getByRole('heading', { name: 'Save your recovery codes' })).toBeVisible()
  await expect(page.getByTestId('recovery-codes').locator('li')).toHaveCount(10)
  await page.getByRole('button', { name: 'I have saved them' }).click()
  await expect(page.getByRole('heading', { name: 'Pinned' })).toBeVisible()

  // Sign out, then back in with a code.
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign out on this device' }).click()
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel(/authenticator app/).fill(totp(secret, 1))
  await page.getByRole('button', { name: 'Sign in' }).click()
  // Back where they were, signed in again.
  await expect(page.getByText(`Signed in as Kid (${username})`)).toBeVisible()
  await expect(page.getByTestId('sync-status')).toHaveAttribute('data-state', 'synced')
})
