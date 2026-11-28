// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deviceNameFromUserAgent } from '../src/auth'
import { cookieFrom, makeApp, SETUP_TOKEN, signUp, totpCode, type TestApp } from './helpers'

let app: TestApp
let cleanup: () => Promise<void>

beforeEach(async () => {
  ;({ app, cleanup } = await makeApp())
})
afterEach(async () => cleanup())

const PASSWORD = 'correct horse battery'

async function login(username: string, password = PASSWORD) {
  return app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } })
}

describe('first-run setup', () => {
  it('requires the setup token and only works once', async () => {
    let res = await app.inject({ method: 'GET', url: '/api/auth/state' })
    expect(res.json()).toEqual({ setupRequired: true, setupTokenRequired: true, user: null })

    res = await app.inject({
      method: 'POST',
      url: '/api/auth/setup',
      payload: { setupToken: 'wrong', username: 'sara', displayName: 'Sara', password: PASSWORD },
    })
    expect(res.statusCode).toBe(403)

    await signUp(app)
    res = await app.inject({
      method: 'POST',
      url: '/api/auth/setup',
      payload: { setupToken: SETUP_TOKEN, username: 'eve', displayName: 'Eve', password: PASSWORD },
    })
    expect(res.statusCode).toBe(403)
    res = await app.inject({ method: 'GET', url: '/api/auth/state' })
    expect(res.json().setupRequired).toBe(false)
  })

  it('needs only a username and password, with no password rules', async () => {
    let res = await app.inject({
      method: 'POST',
      url: '/api/auth/setup',
      payload: { setupToken: SETUP_TOKEN, username: 'sara', password: 'x' },
    })
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ username: 'sara', displayName: 'sara' })
    res = await login('sara', 'x')
    expect(res.json().step).toBe('enroll')
  })
})

describe('dev mode', () => {
  it('skips the setup token and two-factor', async () => {
    await cleanup()
    ;({ app, cleanup } = await makeApp({ devMode: true }))
    let res = await app.inject({ method: 'GET', url: '/api/auth/state' })
    expect(res.json()).toEqual({ setupRequired: true, setupTokenRequired: false, user: null })

    res = await app.inject({
      method: 'POST',
      url: '/api/auth/setup',
      payload: { username: 'sara', password: 'pw' },
    })
    expect(res.statusCode).toBe(201)

    res = await login('sara', 'wrong')
    expect(res.statusCode).toBe(401)
    res = await login('sara', 'pw')
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ step: 'done', user: { username: 'sara' } })
    const cookie = cookieFrom(res)
    res = await app.inject({ method: 'GET', url: '/api/auth/state', headers: { cookie } })
    expect(res.json().user.username).toBe('sara')
  })
})

describe('sign-in with two-factor', () => {
  it('enrolls on first sign-in, then asks for a code', async () => {
    const { cookie, secret, recoveryCodes } = await signUp(app)
    expect(recoveryCodes).toHaveLength(10)

    const state = await app.inject({ method: 'GET', url: '/api/auth/state', headers: { cookie } })
    expect(state.json().user).toMatchObject({ username: 'sara' })

    const step1 = await login('sara')
    expect(step1.json().step).toBe('totp')
    const ok = await app.inject({
      method: 'POST',
      url: '/api/auth/verify',
      payload: { challenge: step1.json().challenge, code: totpCode(secret, 1) },
    })
    expect(ok.statusCode).toBe(200)
    expect(cookieFrom(ok)).toMatch(/^cnotes_session=/)
    expect(String(ok.headers['set-cookie'])).toMatch(/HttpOnly/i)
    expect(String(ok.headers['set-cookie'])).toMatch(/SameSite=Strict/i)
  })

  it('rejects a wrong password without saying which part was wrong', async () => {
    await signUp(app)
    const a = await login('sara', 'wrong password!!')
    const b = await login('nobody', 'wrong password!!')
    expect(a.statusCode).toBe(401)
    expect(b.statusCode).toBe(401)
    expect(a.json()).toEqual(b.json())
  })

  it('rejects a reused code', async () => {
    const { secret } = await signUp(app)
    const code = totpCode(secret, 1)
    const first = await login('sara')
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/auth/verify',
          payload: { challenge: first.json().challenge, code },
        })
      ).statusCode,
    ).toBe(200)
    const second = await login('sara')
    const replay = await app.inject({
      method: 'POST',
      url: '/api/auth/verify',
      payload: { challenge: second.json().challenge, code },
    })
    expect(replay.statusCode).toBe(401)
  })

  it('accepts each recovery code once', async () => {
    const { recoveryCodes } = await signUp(app)
    const use = async () => {
      const step1 = await login('sara')
      return app.inject({
        method: 'POST',
        url: '/api/auth/verify',
        payload: { challenge: step1.json().challenge, code: recoveryCodes[0]!.toUpperCase() },
      })
    }
    expect((await use()).statusCode).toBe(200)
    expect((await use()).statusCode).toBe(401)
  })

  it('limits attempts per challenge', async () => {
    await signUp(app)
    const { challenge } = (await login('sara')).json()
    const codes = []
    for (let i = 0; i < 6; i++) {
      codes.push(
        (
          await app.inject({
            method: 'POST',
            url: '/api/auth/verify',
            payload: { challenge, code: '000000' },
          })
        ).statusCode,
      )
    }
    expect(codes.at(-1)).toBe(429)
  })
})

describe('sessions and members', () => {
  it('lists and revokes sessions', async () => {
    const { cookie } = await signUp(app)
    const list = await app.inject({ method: 'GET', url: '/api/auth/sessions', headers: { cookie } })
    expect(list.json()).toHaveLength(1)
    expect(list.json()[0].current).toBe(true)

    const del = await app.inject({
      method: 'DELETE',
      url: `/api/auth/sessions/${list.json()[0].id}`,
      headers: { cookie },
    })
    expect(del.statusCode).toBe(204)
    const after = await app.inject({
      method: 'GET',
      url: '/api/auth/sessions',
      headers: { cookie },
    })
    expect(after.statusCode).toBe(401)
  })

  it('lets a member add the second person, who enrolls their own 2FA', async () => {
    const sara = await signUp(app)
    const partner = await signUp(app, 'alex', 'another long password', sara.cookie)
    const users = await app.inject({
      method: 'GET',
      url: '/api/auth/users',
      headers: { cookie: partner.cookie },
    })
    expect(users.json().map((u: { username: string }) => u.username)).toEqual(['sara', 'alex'])
  })

  it('logs out', async () => {
    const { cookie } = await signUp(app)
    await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie } })
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(401)
  })

  it('changes the password', async () => {
    const { cookie } = await signUp(app)
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/password',
      headers: { cookie },
      payload: { currentPassword: PASSWORD, newPassword: 'a brand new password' },
    })
    expect(res.statusCode).toBe(204)
    expect((await login('sara')).statusCode).toBe(401)
    expect((await login('sara', 'a brand new password')).statusCode).toBe(200)
  })
})

describe('deviceNameFromUserAgent', () => {
  it('names common devices', () => {
    expect(
      deviceNameFromUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('iPhone · Safari')
    expect(
      deviceNameFromUserAgent(
        'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
      ),
    ).toBe('Android · Chrome')
  })
})
