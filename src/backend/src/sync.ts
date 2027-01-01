// Live sync of Yjs documents over WebSocket (/sync), using Hocuspocus.
// Authentication happens on the HTTP upgrade, using the session cookie.
import type { IncomingMessage } from "node:http"
import type { Duplex } from "node:stream"
import { Hocuspocus } from "@hocuspocus/server"
import { parseDocName, stampArchived, type PublicUser } from "@cnotes/shared"
import type { FastifyBaseLogger } from "fastify"
import { WebSocketServer, type WebSocket } from "ws"
import * as Y from "yjs"
import type { AuthService } from "./auth"
import type { DB } from "./db"
import { SESSION_COOKIE } from "./http"
import type { Projection } from "./projection"

export interface SyncContext {
  user: PublicUser
  sessionId: string
}

export const SYNC_PATH = "/sync"

export class SyncServer {
  readonly hocuspocus: Hocuspocus<SyncContext>
  private wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 })
  private socketsBySession = new Map<string, Set<WebSocket>>()
  private pingTimer: NodeJS.Timeout

  constructor(
    private db: DB,
    private auth: AuthService,
    private projection: Projection,
    private log: FastifyBaseLogger,
    private parseCookie: (header: string) => Record<string, string | undefined>,
  ) {
    this.hocuspocus = new Hocuspocus<SyncContext>({
      name: "cnotes",
      quiet: true,
      debounce: 2000,
      maxDebounce: 10000,
      onConnect: async ({ documentName }) => {
        if (!parseDocName(documentName)) throw new Error("Unknown document")
      },
      onLoadDocument: async ({ documentName, document }) => {
        const row = this.db
          .prepare("SELECT state FROM documents WHERE name = ?")
          .get(documentName) as { state: Buffer } | undefined
        if (row) Y.applyUpdate(document, new Uint8Array(row.state))
        return document
      },
      onStoreDocument: async ({ documentName, document, lastContext }) => {
        this.store(documentName, document, lastContext?.user?.id ?? null)
      },
    })
    // Keep idle connections alive (and detect dead ones) with WebSocket pings.
    this.pingTimer = setInterval(() => {
      for (const ws of this.wss.clients) ws.ping()
    }, 15_000)
    this.pingTimer.unref()
  }

  store(documentName: string, document: Y.Doc, userId: string | null) {
    const ref = parseDocName(documentName)
    if (!ref) return
    if (ref.kind === "page" && this.isDeleted(ref.pageId)) return
    if (ref.kind === "workspace") stampArchived(document, Date.now())
    const state = Buffer.from(Y.encodeStateAsUpdate(document))
    this.db
      .prepare(
        `INSERT INTO documents (name, state, updated_at, updated_by) VALUES (?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at,
           updated_by = excluded.updated_by`,
      )
      .run(documentName, state, Date.now(), userId)
    try {
      if (ref.kind === "workspace") this.projection.applyWorkspace(document, userId)
      else this.projection.applyPage(ref.pageId, document, userId)
    } catch (err) {
      this.log.error({ err, documentName }, "failed to update search index")
    }
  }

  private isDeleted(pageId: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM deleted_pages WHERE id = ?").get(pageId)
  }

  /** Loads a stored document without a live connection (export, tests). */
  loadStored(documentName: string): Y.Doc | null {
    const live = this.hocuspocus.documents.get(documentName)
    if (live) return live
    const row = this.db.prepare("SELECT state FROM documents WHERE name = ?").get(documentName) as
      { state: Buffer } | undefined
    if (!row) return null
    const doc = new Y.Doc()
    Y.applyUpdate(doc, new Uint8Array(row.state))
    return doc
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const reject = (code: number, message: string) => {
      this.log.warn(
        {
          code,
          origin: req.headers.origin,
          host: req.headers.host,
          hasCookie: !!req.headers.cookie,
        },
        "sync connection rejected",
      )
      socket.write(`HTTP/1.1 ${code} ${message}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
      socket.destroy()
    }
    // Block cross-site WebSocket hijacking: the page must come from this host.
    const origin = req.headers.origin
    if (origin) {
      let originHost: string
      try {
        originHost = new URL(origin).host
      } catch {
        return reject(403, "Forbidden")
      }
      if (originHost !== req.headers.host) return reject(403, "Forbidden")
    }
    const cookies = this.parseCookie(req.headers.cookie ?? "")
    const session = this.auth.validateSession(cookies[SESSION_COOKIE])
    if (!session) return reject(401, "Unauthorized")

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      const headers = new Headers()
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string") headers.set(k, v)
      }
      headers.delete("cookie")
      const request = new Request(`http://localhost${req.url ?? "/"}`, { headers })
      const context: SyncContext = { user: session.user, sessionId: session.sessionId }
      const connection = this.hocuspocus.handleConnection(ws, request, context)

      let set = this.socketsBySession.get(session.sessionId)
      if (!set) this.socketsBySession.set(session.sessionId, (set = new Set()))
      set.add(ws)

      ws.on("message", (data: Buffer | ArrayBuffer | Buffer[]) => {
        const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer)
        connection.handleMessage(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength))
      })
      ws.on("pong", () => connection.touch())
      ws.on("close", (code, reason) => {
        set!.delete(ws)
        if (set!.size === 0) this.socketsBySession.delete(session.sessionId)
        connection.handleClose({ code, reason: reason.toString() })
      })
      ws.on("error", (err) => this.log.warn({ err }, "sync socket error"))
    })
  }

  /** Closes live connections of a revoked session. */
  closeSession(sessionId: string) {
    for (const ws of this.socketsBySession.get(sessionId) ?? []) ws.close(4401, "Session ended")
  }

  async close() {
    clearInterval(this.pingTimer)
    this.hocuspocus.flushPendingStores()
    for (const ws of this.wss.clients) ws.terminate()
    this.wss.close()
  }
}
