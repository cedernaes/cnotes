// SPDX-License-Identifier: AGPL-3.0-or-later
// Creates the two household accounts through the API (including 2FA
// enrollment) and stores their signed-in browser state for the tests.
import fs from 'node:fs'
import { request } from '@playwright/test'
import { PORT, SETUP_TOKEN } from '../playwright.config'
import { PASSWORD, STATE, totp } from './helpers'

async function enroll(
  username: string,
  password: string,
  statePath: string,
  create: (r: Awaited<ReturnType<typeof request.newContext>>) => Promise<void>,
) {
  const ctx = await request.newContext({ baseURL: `http://localhost:${PORT}` })
  await create(ctx)
  const login = await ctx.post('/api/auth/login', { data: { username, password } })
  const { challenge, secret } = await login.json()
  const res = await ctx.post('/api/auth/enroll', { data: { challenge, code: totp(secret) } })
  if (!res.ok()) throw new Error(await res.text())
  await ctx.storageState({ path: statePath })
  // Also cache who is signed in, like the app does after login.
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'))
  const { user } = await res.json()
  state.origins = [
    {
      origin: `http://localhost:${PORT}`,
      localStorage: [{ name: 'cnotes:user', value: JSON.stringify(user) }],
    },
  ]
  fs.writeFileSync(statePath, JSON.stringify(state))
  return ctx
}

export default async function globalSetup() {
  fs.mkdirSync('test-results/.auth', { recursive: true })
  const sara = await enroll('sara', PASSWORD, STATE.sara, async (ctx) => {
    const r = await ctx.post('/api/auth/setup', {
      data: { setupToken: SETUP_TOKEN, username: 'sara', displayName: 'Sara', password: PASSWORD },
    })
    if (!r.ok()) throw new Error(await r.text())
  })
  await enroll('alex', PASSWORD, STATE.alex, async () => {
    const r = await sara.post('/api/auth/users', {
      data: { username: 'alex', displayName: 'Alex', password: PASSWORD },
    })
    if (!r.ok()) throw new Error(await r.text())
  })
}
