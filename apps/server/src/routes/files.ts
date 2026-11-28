// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs'
import { Type } from '@sinclair/typebox'
import { Attachment, isPageId, MAX_UPLOAD_BYTES } from '@cnotes/shared'
import type { FastifyInstance } from 'fastify'
import type { AuthService } from '../auth'
import type { FileStore } from '../files'
import { requireSession } from '../http'
import type { Projection } from '../projection'

export async function fileRoutes(
  app: FastifyInstance,
  opts: { auth: AuthService; files: FileStore; projection: Projection },
) {
  const authed = requireSession(opts.auth)

  app.post<{ Querystring: { pageId: string } }>(
    '/files',
    {
      preHandler: authed,
      schema: {
        querystring: Type.Object({ pageId: Type.String({ maxLength: 64 }) }),
        response: { 201: Attachment },
      },
    },
    async (req, reply) => {
      if (!isPageId(req.query.pageId)) return reply.code(400).send({ error: 'Invalid page' })
      const file = await req.file({ limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } })
      if (!file) return reply.code(400).send({ error: 'No file' })
      const data = await file.toBuffer()
      if (file.file.truncated) return reply.code(413).send({ error: 'File is too large' })
      const attachment = await opts.files.save({
        pageId: req.query.pageId,
        filename: file.filename,
        mime: file.mimetype,
        data,
        userId: req.session!.user.id,
      })
      opts.projection.reindexAttachments(req.query.pageId)
      return reply.code(201).send(attachment)
    },
  )

  app.get<{ Params: { id: string } }>(
    '/files/:id',
    { preHandler: authed, schema: { params: Type.Object({ id: Type.String({ maxLength: 64 }) }) } },
    async (req, reply) => {
      const file = opts.files.get(req.params.id)
      if (!file || !fs.existsSync(file.path)) return reply.code(404).send({ error: 'Not found' })
      const disposition = file.isImage ? 'inline' : 'attachment'
      reply
        .header('Content-Type', file.isImage ? file.mime : file.mime || 'application/octet-stream')
        .header('Content-Length', file.size)
        .header(
          'Content-Disposition',
          `${disposition}; filename="${file.filename.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
        )
        // Attachments never change; let the service worker and browser keep them.
        .header('Cache-Control', 'private, max-age=31536000, immutable')
        // Never let an uploaded file run scripts in our origin.
        .header(
          'Content-Security-Policy',
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        )
      return reply.send(fs.createReadStream(file.path))
    },
  )
}
