import {
  ARCHIVE_DAYS,
  attachmentIds,
  CONTENT_FIELD,
  listPages,
  pageDocName,
  pagesMap,
  parseDocName,
  pinnedMap,
  stampArchived,
  WORKSPACE_DOC,
} from "@cnotes/shared"
import type { FastifyBaseLogger } from "fastify"
import type { DB } from "./db"
import type { FileStore } from "./files"
import type { SyncServer } from "./sync"

const DAY = 24 * 60 * 60 * 1000

/** Permanently deletes pages that have been in the archive for ARCHIVE_DAYS. */
export class ArchiveCleaner {
  private timer: NodeJS.Timeout | null = null

  constructor(
    private db: DB,
    private sync: SyncServer,
    private files: FileStore,
    private log: FastifyBaseLogger,
  ) {}

  start() {
    void this.tick()
    this.timer = setInterval(() => void this.tick(), 60 * 60 * 1000)
    this.timer.unref()
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
  }

  async tick(now = Date.now()) {
    try {
      const stored = this.sync.loadStored(WORKSPACE_DOC)
      if (!stored || !listPages(stored).some((p) => p.archived)) return
      const workspace = await this.sync.hocuspocus.openDirectConnection(WORKSPACE_DOC)
      try {
        // Checked and deleted in one go, so a page can't be restored in between.
        await workspace.transact((doc) => {
          stampArchived(doc, now)
          const expired = listPages(doc)
            .filter((p) => p.archived && now - p.archivedAt >= ARCHIVE_DAYS * DAY)
            .map((p) => p.id)
          if (!expired.length) return
          // Content first: if the server stops halfway, the page is still listed and the next
          // run finishes the job.
          this.deleteContent(expired, now)
          for (const id of expired) {
            pagesMap(doc).delete(id)
            pinnedMap(doc).delete(id)
          }
          this.log.info({ pages: expired }, "deleted archived pages permanently")
        })
      } finally {
        await workspace.disconnect()
      }
    } catch (err) {
      this.log.error({ err }, "cleaning the archive failed")
    }
  }

  private deleteContent(pageIds: string[], now: number) {
    const attachments = this.files.all().filter((a) => pageIds.includes(a.pageId))
    const usedBy = attachments.length ? this.attachmentUse(pageIds) : new Map<string, string>()
    this.db.transaction(() => {
      for (const id of pageIds) {
        this.db
          .prepare("INSERT OR IGNORE INTO deleted_pages (id, deleted_at) VALUES (?, ?)")
          .run(id, now)
        this.db.prepare("DELETE FROM documents WHERE name = ?").run(pageDocName(id))
        this.db.prepare("DELETE FROM pages WHERE id = ?").run(id)
        this.db.prepare("DELETE FROM search_fts WHERE page_id = ?").run(id)
      }
      for (const a of attachments) {
        const otherPage = usedBy.get(a.id)
        if (otherPage) this.files.move(a.id, otherPage)
      }
    })()
    for (const a of attachments) if (!usedBy.has(a.id)) this.files.delete(a.id)
  }

  /** Attachment id -> a page that shows it, other than `except`. Copied text brings its photos along. */
  private attachmentUse(except: string[]): Map<string, string> {
    const names = new Set(this.sync.hocuspocus.documents.keys())
    for (const { name } of this.db.prepare("SELECT name FROM documents").all() as {
      name: string
    }[])
      names.add(name)
    const use = new Map<string, string>()
    for (const name of names) {
      const ref = parseDocName(name)
      if (ref?.kind !== "page" || except.includes(ref.pageId)) continue
      const doc = this.sync.loadStored(name)
      if (!doc) continue
      for (const id of attachmentIds(doc.getXmlFragment(CONTENT_FIELD))) use.set(id, ref.pageId)
    }
    return use
  }
}
