// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as OTPAuth from 'otpauth'
import { buildApp } from '../src/app'
import { loadConfig, type Config } from '../src/config'

export const SETUP_TOKEN = 'test-setup-token'

export async function makeApp(overrides: Partial<Config> = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cnotes-test-'))
  const app = await buildApp(
    {
      ...loadConfig({}),
      dataDir,
      logLevel: 'silent',
      version: '1.2.3',
      setupToken: SETUP_TOKEN,
      ...overrides,
    },
    { backups: false },
  )
  const cleanup = async () => {
    await app.close()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
  return { app, dataDir, cleanup }
}

export type TestApp = Awaited<ReturnType<typeof makeApp>>['app']

/** TOTP code for a time step after the current one (the server rejects reuse of a step). */
export function totpCode(secret: string, offsetSteps = 0): string {
  return OTPAuth.TOTP.generate({
    secret: OTPAuth.Secret.fromBase32(secret),
    timestamp: Date.now() + offsetSteps * 30_000,
  })
}

export function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const list = Array.isArray(raw) ? raw : [raw]
  const c = list.find((v) => typeof v === 'string' && v.startsWith('cnotes_session='))
  if (!c) throw new Error('no session cookie')
  return (c as string).split(';')[0]!
}

/** Creates an account (first one via setup), enrolls 2FA and returns a session cookie. */
export async function signUp(
  app: TestApp,
  username = 'sara',
  password = 'correct horse battery',
  asCookie?: string,
) {
  if (!asCookie) {
    const setup = await app.inject({
      method: 'POST',
      url: '/api/auth/setup',
      payload: { setupToken: SETUP_TOKEN, username, displayName: username, password },
    })
    if (setup.statusCode !== 201) throw new Error(setup.body)
  } else {
    const created = await app.inject({
      method: 'POST',
      url: '/api/auth/users',
      headers: { cookie: asCookie },
      payload: { username, displayName: username, password },
    })
    if (created.statusCode !== 201) throw new Error(created.body)
  }
  const login = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password },
  })
  const { challenge, secret } = login.json()
  const enroll = await app.inject({
    method: 'POST',
    url: '/api/auth/enroll',
    payload: { challenge, code: totpCode(secret) },
  })
  if (enroll.statusCode !== 200) throw new Error(enroll.body)
  return {
    cookie: cookieFrom(enroll),
    secret,
    recoveryCodes: enroll.json().recoveryCodes as string[],
  }
}
