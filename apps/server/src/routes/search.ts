// SPDX-License-Identifier: AGPL-3.0-or-later
import { Type } from '@sinclair/typebox'
import { SearchResponse } from '@cnotes/shared'
import type { FastifyInstance } from 'fastify'
import type { AuthService } from '../auth'
import type { DB } from '../db'
import { requireSession } from '../http'

/** Markers around matched text in snippets; the client turns them into highlights. */
export const HL_START = '\u0002'
export const HL_END = '\u0003'

export function ftsQuery(q: string): string | null {
  const terms = q
    .split(/\s+/)
    .map((t) => t.replace(/"/g, ''))
    .filter((t) => [...t].length >= 3)
  if (!terms.length) return null
  return terms.map((t) => `"${t}"`).join(' ')
}

export function search(db: DB, q: string, limit = 30) {
  const query = q.trim().slice(0, 200)
  if (!query) return []
  const fts = ftsQuery(query)
  if (fts) {
    return db
      .prepare(
        `SELECT f.page_id AS pageId, p.title AS title,
           snippet(search_fts, 2, '${HL_START}', '${HL_END}', '…', 16) AS snippet
         FROM search_fts f JOIN pages p ON p.id = f.page_id
         WHERE search_fts MATCH ? AND p.archived = 0
         ORDER BY bm25(search_fts, 0, 10, 1) LIMIT ?`,
      )
      .all(fts, limit) as { pageId: string; title: string; snippet: string }[]
  }
  // Fewer than three characters: the trigram index can't help, use LIKE.
  const like = `%${query.replace(/[\\%_]/g, (c) => '\\' + c)}%`
  return db
    .prepare(
      `SELECT id AS pageId, title, substr(body, 1, 120) AS snippet FROM pages
         WHERE archived = 0 AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')
         ORDER BY updated_at DESC LIMIT ?`,
    )
    .all(like, like, limit) as { pageId: string; title: string; snippet: string }[]
}

export async function searchRoutes(app: FastifyInstance, opts: { auth: AuthService; db: DB }) {
  app.get<{ Querystring: { q: string } }>(
    '/search',
    {
      preHandler: requireSession(opts.auth),
      schema: {
        querystring: Type.Object({ q: Type.String({ maxLength: 200 }) }),
        response: { 200: SearchResponse },
      },
    },
    async (req) => ({ hits: search(opts.db, req.query.q) }),
  )
}
