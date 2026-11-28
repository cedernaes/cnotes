// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyBaseLogger } from 'fastify'
import type { DB } from './db'

/**
 * Daily online backup of the SQLite database into DATA_DIR/backups.
 * Attachments in DATA_DIR/files never change once written, so copying that
 * folder (and secret.key) off the server alongside the backups is enough.
 */
export class BackupScheduler {
  private timer: NodeJS.Timeout | null = null
  private running = false
  readonly dir: string

  constructor(
    private db: DB,
    dataDir: string,
    private log: FastifyBaseLogger,
    private opts: { hour: number; keep: number },
  ) {
    this.dir = path.join(dataDir, 'backups')
  }

  start() {
    fs.mkdirSync(this.dir, { recursive: true })
    void this.tick()
    this.timer = setInterval(() => void this.tick(), 15 * 60 * 1000)
    this.timer.unref()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
  }

  fileFor(date: Date): string {
    return path.join(this.dir, `cnotes-${date.toISOString().slice(0, 10)}.sqlite`)
  }

  async tick(now = new Date()) {
    if (this.running) return
    const file = this.fileFor(now)
    const hasAny = fs.readdirSync(this.dir).some((f) => f.endsWith('.sqlite'))
    // Run at the configured hour, or right away if there is no backup at all.
    if (fs.existsSync(file) || (hasAny && now.getHours() < this.opts.hour)) return
    this.running = true
    try {
      await this.db.backup(`${file}.partial`)
      fs.renameSync(`${file}.partial`, file)
      this.log.info({ file }, 'database backup written')
      this.prune()
    } catch (err) {
      this.log.error({ err }, 'database backup failed')
    } finally {
      this.running = false
    }
  }

  prune() {
    const files = fs
      .readdirSync(this.dir)
      .filter((f) => /^cnotes-\d{4}-\d{2}-\d{2}\.sqlite$/.test(f))
      .sort()
    for (const f of files.slice(0, Math.max(0, files.length - this.opts.keep))) {
      fs.rmSync(path.join(this.dir, f))
    }
  }
}
