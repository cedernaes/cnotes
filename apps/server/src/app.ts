// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import helmet from '@fastify/helmet'
import fastifyStatic from '@fastify/static'
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox'
import { HealthResponse } from '@cnotes/shared'
import Fastify from 'fastify'
import type { Config } from './config'

export async function buildApp(config: Config) {
  const app = Fastify({
    logger: { level: config.logLevel },
    trustProxy: config.trustProxy,
  }).withTypeProvider<TypeBoxTypeProvider>()

  const indexFile = config.webRoot ? findIndexFile(config.webRoot) : null
  // The prerendered shell contains small inline bootstrap scripts from
  // TanStack Router. Allow exactly those by hash instead of 'unsafe-inline'.
  const shellScriptHashes = indexFile
    ? inlineScriptHashes(fs.readFileSync(path.join(config.webRoot, indexFile), 'utf8'))
    : []

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", ...shellScriptHashes],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
  })

  app.get('/api/health', { schema: { response: { 200: HealthResponse } } }, async () => ({
    status: 'ok' as const,
    version: config.version,
  }))

  if (config.webRoot && indexFile) {
    await app.register(fastifyStatic, {
      root: config.webRoot,
      wildcard: false,
      index: false,
      setHeaders(reply, filePath) {
        // Hashed build assets never change; everything else must revalidate
        // so new versions (and the service worker) are picked up.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          reply.header('Cache-Control', 'public, max-age=31536000, immutable')
        } else {
          reply.header('Cache-Control', 'no-cache')
        }
      },
    })

    // Single-page app: unknown GET routes outside /api get the app shell.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) {
        return reply.header('Cache-Control', 'no-cache').sendFile(indexFile)
      }
      return reply.code(404).send({ error: 'Not Found' })
    })
  }

  return app
}

/** TanStack Start's SPA mode writes the app shell as _shell.html; fall back to index.html. */
function findIndexFile(webRoot: string): string {
  for (const name of ['_shell.html', 'index.html']) {
    if (fs.existsSync(path.join(webRoot, name))) return name
  }
  throw new Error(`No _shell.html or index.html found in WEB_ROOT ${webRoot}`)
}

/** CSP source expressions ('sha256-…') for every inline <script> in an HTML document. */
export function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>()
  for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = match[1] ?? ''
    if (!body) continue
    hashes.add(`'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`)
  }
  return [...hashes]
}
