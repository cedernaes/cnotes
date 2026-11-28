// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test'

test('home page loads and reaches the server', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Cnotes' })).toBeVisible()
  await expect(page.getByTestId('server-status')).toHaveText(/Server online/)
  // Fails on CSP violations or hydration errors.
  expect(errors).toEqual([])
})

test('client-side navigation and deep links work', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL(/\/about$/)
  await expect(page.getByRole('link', { name: 'Source code' })).toHaveAttribute(
    'href',
    'https://github.com/cedernaes/cnotes',
  )

  await page.goto('/about')
  await expect(page.getByRole('heading', { name: 'About Cnotes' })).toBeVisible()
})

test('app opens offline after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByTestId('server-status')).toHaveText(/Server online/)
  // Wait until the service worker is installed and controls the page.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  await context.setOffline(true)
  await page.goto('/about')
  await expect(page.getByRole('heading', { name: 'About Cnotes' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByTestId('server-status')).toHaveText('Offline')
  await context.setOffline(false)
})

test('manifest is installable', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest')
  expect(res.ok()).toBe(true)
  const manifest = await res.json()
  expect(manifest).toMatchObject({ name: 'Cnotes', display: 'standalone', start_url: '/' })
})
