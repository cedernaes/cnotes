// SPDX-License-Identifier: AGPL-3.0-or-later
import path from 'node:path'

export interface Config {
  host: string
  port: number
  /** Folder for the SQLite database, attachments, backups and secret key. */
  dataDir: string
  /** Built web app to serve. Empty string disables static serving (dev). */
  webRoot: string
  /** Value for Fastify's trustProxy, e.g. the Nginx address or a CIDR. */
  trustProxy: string | boolean
  logLevel: string
  version: string
  /** 'auto' marks cookies Secure when the request came over HTTPS. */
  cookieSecure: boolean | 'auto'
  /** Fixed token for creating the first account (otherwise random, printed in the log). */
  setupToken: string | null
  /** Base64 32-byte key for encrypting 2FA secrets (otherwise DATA_DIR/secret.key). */
  secretKey: string | null
  /** Development only: no two-factor and no setup token. Never enable on a reachable server. */
  devMode: boolean
  backupHour: number
  backupKeep: number
}

function int(value: string | undefined, fallback: number, name: string, min: number, max: number) {
  if (value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Invalid ${name}: ${value}`)
  return n
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const trustProxy = env.TRUST_PROXY
  const cookieSecure = env.COOKIE_SECURE
  return {
    host: env.HOST ?? '0.0.0.0',
    port: int(env.PORT, 3000, 'PORT', 1, 65535),
    dataDir: path.resolve(env.DATA_DIR ?? './data'),
    webRoot: env.WEB_ROOT === undefined || env.WEB_ROOT === '' ? '' : path.resolve(env.WEB_ROOT),
    trustProxy:
      trustProxy === undefined || trustProxy === '' || trustProxy === 'false'
        ? false
        : trustProxy === 'true'
          ? true
          : trustProxy,
    logLevel: env.LOG_LEVEL ?? 'info',
    version: env.CNOTES_VERSION ?? '0.0.0-dev',
    cookieSecure: cookieSecure === 'true' ? true : cookieSecure === 'false' ? false : 'auto',
    setupToken: env.CNOTES_SETUP_TOKEN || null,
    secretKey: env.CNOTES_SECRET_KEY || null,
    devMode: env.DEV_MODE === 'true',
    backupHour: int(env.BACKUP_HOUR, 3, 'BACKUP_HOUR', 0, 23),
    backupKeep: int(env.BACKUP_KEEP, 14, 'BACKUP_KEEP', 1, 365),
  }
}
