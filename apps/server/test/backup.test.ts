// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { makeApp, signUp, type TestApp } from './helpers'

let app: TestApp
let cleanup: () => Promise<void>

beforeEach(async () => {
  ;({ app, cleanup } = await makeApp())
})
afterEach(async () => cleanup())

describe('backups', () => {
  it('writes a restorable backup and keeps only the newest ones', async () => {
    await signUp(app)
    const backups = app.cnotes.backups
    fs.mkdirSync(backups.dir, { recursive: true })
    // Older backups that should be pruned (keep defaults to 14).
    for (let d = 1; d <= 15; d++) {
      fs.writeFileSync(backups.fileFor(new Date(Date.UTC(2020, 0, d))), '')
    }
    const now = new Date(2026, 10, 28, 4, 0)
    await backups.tick(now)
    const file = backups.fileFor(now)
    expect(fs.existsSync(file)).toBe(true)
    expect(fs.readdirSync(backups.dir).filter((f) => f.endsWith('.sqlite'))).toHaveLength(14)

    const copy = new Database(file, { readonly: true })
    expect(copy.prepare('SELECT username FROM users').get()).toEqual({ username: 'sara' })
    copy.close()
  })

  it('waits for the configured hour once a backup exists', async () => {
    const backups = app.cnotes.backups
    fs.mkdirSync(backups.dir, { recursive: true })
    fs.writeFileSync(backups.fileFor(new Date(2026, 10, 27, 12)), '')
    const early = new Date(2026, 10, 28, 1, 0)
    await backups.tick(early)
    expect(fs.existsSync(backups.fileFor(early))).toBe(false)
  })
})
