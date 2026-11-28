// SPDX-License-Identifier: AGPL-3.0-or-later
import path from 'node:path'

export interface Config {
  host: string
  port: number
  /** Folder for the SQLite database and attachments. */
  dataDir: string
  /** Built web app to serve. Empty string disables static serving (dev). */
  webRoot: string
  /** Value for Fastify's trustProxy, e.g. the Nginx address. */
  trustProxy: string | boolean
  logLevel: string
  version: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`)
  }
  const trustProxy = env.TRUST_PROXY
  return {
    host: env.HOST ?? '0.0.0.0',
    port,
    dataDir: path.resolve(env.DATA_DIR ?? './data'),
    webRoot: env.WEB_ROOT === undefined ? '' : path.resolve(env.WEB_ROOT),
    trustProxy:
      trustProxy === undefined || trustProxy === '' || trustProxy === 'false'
        ? false
        : trustProxy === 'true'
          ? true
          : trustProxy,
    logLevel: env.LOG_LEVEL ?? 'info',
    version: env.CNOTES_VERSION ?? '0.0.0-dev',
  }
}
