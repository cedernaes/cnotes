// SPDX-License-Identifier: AGPL-3.0-or-later
// Keeps the SQL "projection" (pages table + search index) in step with the
// Yjs documents, which remain the source of truth. Everything here can be
// rebuilt from the documents table.
import { CONTENT_FIELD, contentToText, listPages, type PageMeta } from '@cnotes/shared'
import * as Y from 'yjs'
import type { DB } from './db'

export class Projection {
  constructor(private db: DB) {}

  applyWorkspace(doc: Y.Doc, updatedBy: string | null) {
    const pages = listPages(doc)
    const now = Date.now()
    const existing = new Map(
      (
        this.db.prepare('SELECT id, title, parent_id, archived FROM pages').all() as {
          id: string
          title: string
          parent_id: string | null
          archived: number
        }[]
      ).map((r) => [r.id, r]),
    )
    const upsert = this.db.prepare(
      `INSERT INTO pages (id, title, parent_id, archived, updated_at, updated_by)
       VALUES (@id, @title, @parentId, @archived, @updatedAt, @updatedBy)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, parent_id = excluded.parent_id,
         archived = excluded.archived, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    this.db.transaction(() => {
      for (const p of pages) {
        const old = existing.get(p.id)
        const changed =
          !old ||
          old.title !== p.title ||
          old.parent_id !== p.parentId ||
          !!old.archived !== p.archived
        if (!changed) continue
        upsert.run({
          id: p.id,
          title: p.title,
          parentId: p.parentId,
          archived: p.archived ? 1 : 0,
          updatedAt: p.updatedAt || now,
          updatedBy: p.updatedBy || updatedBy,
        })
        this.reindex(p.id)
      }
    })()
  }

  applyPage(pageId: string, doc: Y.Doc, updatedBy: string | null) {
    const body = contentToText(doc.getXmlFragment(CONTENT_FIELD))
    this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO pages (id, title, body, updated_at, updated_by) VALUES (?, '', ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at,
             updated_by = excluded.updated_by`,
        )
        .run(pageId, body, Date.now(), updatedBy)
      this.reindex(pageId)
    })()
  }

  private reindex(pageId: string) {
    const row = this.db.prepare('SELECT title, body FROM pages WHERE id = ?').get(pageId) as
      { title: string; body: string } | undefined
    this.db.prepare('DELETE FROM search_fts WHERE page_id = ?').run(pageId)
    if (row) {
      const files = (
        this.db.prepare('SELECT filename FROM attachments WHERE page_id = ?').all(pageId) as {
          filename: string
        }[]
      ).map((f) => f.filename)
      this.db
        .prepare('INSERT INTO search_fts (page_id, title, body) VALUES (?, ?, ?)')
        .run(pageId, row.title, [row.body, ...files].join('\n'))
    }
  }

  reindexAttachments(pageId: string) {
    this.reindex(pageId)
  }
}

export type { PageMeta }
