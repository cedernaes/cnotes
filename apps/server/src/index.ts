// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs'
import { buildApp } from './app'
import { loadConfig } from './config'

const config = loadConfig()
fs.mkdirSync(config.dataDir, { recursive: true })

const app = await buildApp(config)

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, 'shutting down')
    void app.close().then(() => process.exit(0))
  })
}

await app.listen({ host: config.host, port: config.port })
