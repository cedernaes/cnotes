// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { inlineScriptHashes } from '../src/app'
import { loadConfig } from '../src/config'
import { makeApp, type TestApp } from './helpers'

describe('static app serving', () => {
  let webRoot: string
  let app: TestApp
  let cleanup: () => Promise<void>

  beforeAll(async () => {
    webRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cnotes-web-'))
    fs.writeFileSync(
      path.join(webRoot, '_shell.html'),
      '<!doctype html><title>Cnotes</title><script>window.x=1</script>',
    )
    fs.mkdirSync(path.join(webRoot, 'assets'))
    fs.writeFileSync(path.join(webRoot, 'assets', 'app-abc123.js'), 'console.log(1)')
    ;({ app, cleanup } = await makeApp({ webRoot }))
  })

  afterAll(async () => {
    await cleanup()
    fs.rmSync(webRoot, { recursive: true, force: true })
  })

  it('reports health', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ status: 'ok', version: '1.2.3' })
  })

  it('serves the app shell for client routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/pages/some-page' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['content-type']).toContain('text/html')
    expect(res.headers['cache-control']).toBe('no-cache')
    expect(res.body).toContain('<title>Cnotes</title>')
  })

  it('caches hashed assets forever', async () => {
    const res = await app.inject({ method: 'GET', url: '/assets/app-abc123.js' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toContain('immutable')
  })

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/nope' })
    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ error: 'Not Found' })
  })

  it('sends security headers and allows the shell scripts by hash only', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' })
    const csp = String(res.headers['content-security-policy'])
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain(inlineScriptHashes('<script>window.x=1</script>')[0])
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/)
    expect(res.headers['x-content-type-options']).toBe('nosniff')
  })

  it('blocks cross-origin state-changing requests', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: 'https://evil.example', host: 'notes.example.se' },
      payload: { username: 'x', password: 'y' },
    })
    expect(res.statusCode).toBe(403)
  })
})

describe('inlineScriptHashes', () => {
  it('hashes inline scripts and skips external ones', () => {
    const html =
      '<script>a()</script><script type="module" src="/x.js"></script><script data-x="">b()</script>'
    const hashes = inlineScriptHashes(html)
    expect(hashes).toHaveLength(2)
    expect(hashes[0]).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/)
  })
})

describe('loadConfig', () => {
  it('parses TRUST_PROXY', () => {
    expect(loadConfig({}).trustProxy).toBe(false)
    expect(loadConfig({ TRUST_PROXY: 'true' }).trustProxy).toBe(true)
    expect(loadConfig({ TRUST_PROXY: '172.16.0.0/12' }).trustProxy).toBe('172.16.0.0/12')
  })

  it('rejects invalid numbers', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow('Invalid PORT')
    expect(() => loadConfig({ BACKUP_HOUR: '25' })).toThrow('Invalid BACKUP_HOUR')
  })
})
