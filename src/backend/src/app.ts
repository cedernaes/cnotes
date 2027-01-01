import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import cookie from "@fastify/cookie"
import helmet from "@fastify/helmet"
import multipart from "@fastify/multipart"
import rateLimit from "@fastify/rate-limit"
import fastifyStatic from "@fastify/static"
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox"
import { HealthResponse, MAX_UPLOAD_BYTES } from "@cnotes/shared"
import Fastify from "fastify"
import { ArchiveCleaner } from "./archive"
import { AuthService } from "./auth"
import { BackupScheduler } from "./backup"
import type { Config } from "./config"
import { openDb } from "./db"
import { buildExport, exportZipName } from "./export"
import { FileStore } from "./files"
import { requireSession } from "./http"
import { Projection } from "./projection"
import { authRoutes } from "./routes/auth"
import { fileRoutes } from "./routes/files"
import { searchRoutes } from "./routes/search"
import { loadSecretKey, randomId } from "./secrets"
import { SYNC_PATH, SyncServer } from "./sync"

export async function buildApp(config: Config, opts: { scheduledJobs?: boolean } = {}) {
  const app = Fastify({
    logger: { level: config.logLevel },
    trustProxy: config.trustProxy,
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<TypeBoxTypeProvider>()

  fs.mkdirSync(config.dataDir, { recursive: true })
  const db = openDb(config.dataDir)
  const auth = new AuthService(db, loadSecretKey(config.dataDir, config.secretKey ?? undefined))
  const projection = new Projection(db)
  const files = new FileStore(db, config.dataDir)

  if (config.devMode) {
    app.log.warn(
      "DEV_MODE is on: no two-factor and no setup token. Never use this on a reachable server.",
    )
  }
  let setupToken: string | null = null
  if (auth.userCount() === 0 && !config.devMode) {
    setupToken = config.setupToken ?? randomId(9)
    if (!config.setupToken) {
      app.log.warn(
        `No accounts yet. Open cnotes in a browser and use this setup token: ${setupToken}`,
      )
    }
  }
  const getSetupToken = () => (auth.userCount() === 0 ? setupToken : null)

  await app.register(cookie)
  await app.register(rateLimit, { global: false })
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 0 } })
  app.decorateRequest("session", null)

  const indexFile = config.webRoot ? findIndexFile(config.webRoot) : null
  // The prerendered shell contains small inline bootstrap scripts from
  // TanStack Router. Allow exactly those by hash instead of 'unsafe-inline'.
  const shellScriptHashes = indexFile
    ? inlineScriptHashes(fs.readFileSync(path.join(config.webRoot, indexFile), "utf8"))
    : []

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", ...shellScriptHashes],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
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

  // CSRF protection on top of SameSite=Strict cookies: state-changing
  // requests from a browser must come from our own origin.
  app.addHook("onRequest", async (req, reply) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return
    const origin = req.headers.origin
    if (origin) {
      let host: string | null = null
      try {
        host = new URL(origin).host
      } catch {
        /* invalid */
      }
      if (host !== req.headers.host)
        return reply.code(403).send({ error: "Cross-origin request blocked" })
    } else {
      const site = req.headers["sec-fetch-site"]
      if (site && site !== "same-origin" && site !== "none") {
        return reply.code(403).send({ error: "Cross-origin request blocked" })
      }
    }
  })

  const sync = new SyncServer(db, auth, projection, app.log, (h) => app.parseCookie(h))
  app.server.on("upgrade", (req, socket, head) => {
    const url = req.url ?? ""
    if (url === SYNC_PATH || url.startsWith(`${SYNC_PATH}?`) || url.startsWith(`${SYNC_PATH}/`)) {
      sync.handleUpgrade(req, socket, head)
    } else {
      socket.destroy()
    }
  })

  app.get("/api/health", { schema: { response: { 200: HealthResponse } } }, async () => ({
    status: "ok" as const,
    version: config.version,
  }))

  await app.register(
    async (api) => {
      await api.register(authRoutes, {
        prefix: "/auth",
        auth,
        config,
        getSetupToken,
        onSessionRevoked: (id: string) => sync.closeSession(id),
      })
      await api.register(fileRoutes, { auth, files, projection })
      await api.register(searchRoutes, { auth, db })
      api.get("/export", { preHandler: requireSession(auth) }, async (_req, reply) => {
        const zip = buildExport((name) => sync.loadStored(name), files, auth.listUsers())
        return reply
          .header("Content-Type", "application/zip")
          .header("Content-Disposition", `attachment; filename="${exportZipName()}"`)
          .header("Cache-Control", "no-store")
          .send(Buffer.from(zip))
      })
    },
    { prefix: "/api" },
  )

  if (config.webRoot && indexFile) {
    await app.register(fastifyStatic, {
      root: config.webRoot,
      wildcard: false,
      index: false,
      setHeaders(reply, filePath) {
        // Hashed build assets never change; everything else must revalidate
        // so new versions (and the service worker) are picked up.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          reply.header("Cache-Control", "public, max-age=31536000, immutable")
        } else {
          reply.header("Cache-Control", "no-cache")
        }
      },
    })

    // Single-page app: unknown GET routes outside /api get the app shell.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api/")) {
        return reply.header("Cache-Control", "no-cache").sendFile(indexFile)
      }
      return reply.code(404).send({ error: "Not Found" })
    })
  } else {
    app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: "Not Found" }))
  }

  const backups = new BackupScheduler(db, config.dataDir, app.log, {
    hour: config.backupHour,
    keep: config.backupKeep,
  })
  const archive = new ArchiveCleaner(db, sync, files, app.log)
  if (opts.scheduledJobs !== false) {
    backups.start()
    archive.start()
  }

  app.addHook("onClose", async () => {
    backups.stop()
    archive.stop()
    await sync.close()
    db.close()
  })

  return Object.assign(app, {
    cnotes: { db, auth, sync, files, projection, backups, archive, getSetupToken },
  })
}

/** TanStack Start's SPA mode writes the app shell as _shell.html; fall back to index.html. */
function findIndexFile(webRoot: string): string {
  for (const name of ["_shell.html", "index.html"]) {
    if (fs.existsSync(path.join(webRoot, name))) return name
  }
  throw new Error(`No _shell.html or index.html found in WEB_ROOT ${webRoot}`)
}

/** CSP source expressions ('sha256-…') for every inline <script> in an HTML document. */
export function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>()
  for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = match[1] ?? ""
    if (!body) continue
    hashes.add(`'sha256-${crypto.createHash("sha256").update(body, "utf8").digest("base64")}'`)
  }
  return [...hashes]
}
