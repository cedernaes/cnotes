import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import type { Attachment } from "@cnotes/shared"
import sharp from "sharp"
import type { DB } from "./db"
import { randomId } from "./secrets"

/** Images that are shown inline. Everything else is a download. */
const INLINE_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
])
const MAX_IMAGE_EDGE = 2560

interface AttachmentRow {
  id: string
  page_id: string
  sha256: string
  filename: string
  mime: string
  size: number
  width: number | null
  height: number | null
  uploaded_by: string
  created_at: number
}

function toApi(r: AttachmentRow): Attachment {
  return {
    id: r.id,
    filename: r.filename,
    mime: r.mime,
    size: r.size,
    isImage: INLINE_IMAGE_TYPES.has(r.mime),
    ...(r.width ? { width: r.width } : {}),
    ...(r.height ? { height: r.height } : {}),
  }
}

export function safeFilename(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/"))
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_").trim()
  return (cleaned || "file").slice(0, 200)
}

export class FileStore {
  readonly root: string

  constructor(
    private db: DB,
    dataDir: string,
  ) {
    this.root = path.join(dataDir, "files")
    fs.mkdirSync(this.root, { recursive: true })
  }

  pathFor(sha: string): string {
    return path.join(this.root, sha.slice(0, 2), sha.slice(2, 4), sha)
  }

  get(id: string): (Attachment & { path: string; pageId: string }) | null {
    const row = this.db.prepare("SELECT * FROM attachments WHERE id = ?").get(id) as
      AttachmentRow | undefined
    return row ? { ...toApi(row), path: this.pathFor(row.sha256), pageId: row.page_id } : null
  }

  all(): (Attachment & { path: string; pageId: string })[] {
    return (this.db.prepare("SELECT * FROM attachments").all() as AttachmentRow[]).map((r) => ({
      ...toApi(r),
      path: this.pathFor(r.sha256),
      pageId: r.page_id,
    }))
  }

  /** Makes an attachment belong to another page. */
  move(id: string, pageId: string) {
    this.db.prepare("UPDATE attachments SET page_id = ? WHERE id = ?").run(pageId, id)
  }

  /** Deletes an attachment, and its file unless the same file was also uploaded elsewhere. */
  delete(id: string) {
    const row = this.db.prepare("DELETE FROM attachments WHERE id = ? RETURNING sha256").get(id) as
      { sha256: string } | undefined
    if (!row) return
    const shared = this.db.prepare("SELECT 1 FROM attachments WHERE sha256 = ?").get(row.sha256)
    if (!shared) fs.rmSync(this.pathFor(row.sha256), { force: true })
  }

  /**
   * Stores an upload. Images are auto-rotated, downscaled to a sensible size
   * and re-encoded, which also strips EXIF data such as GPS location.
   */
  async save(input: {
    pageId: string
    filename: string
    mime: string
    data: Buffer
    userId: string
  }): Promise<Attachment> {
    let { data, mime } = input
    let width: number | null = null
    let height: number | null = null

    if (INLINE_IMAGE_TYPES.has(mime) && mime !== "image/gif") {
      try {
        const img = sharp(data, { failOn: "error" }).rotate().resize({
          width: MAX_IMAGE_EDGE,
          height: MAX_IMAGE_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        const out =
          mime === "image/png"
            ? await img.png().toBuffer({ resolveWithObject: true })
            : mime === "image/webp"
              ? await img.webp({ quality: 85 }).toBuffer({ resolveWithObject: true })
              : mime === "image/avif"
                ? await img.avif({ quality: 60 }).toBuffer({ resolveWithObject: true })
                : await img
                    .jpeg({ quality: 85, mozjpeg: true })
                    .toBuffer({ resolveWithObject: true })
        data = out.data
        width = out.info.width
        height = out.info.height
      } catch {
        // Not a decodable image after all: keep it as a plain file.
        mime = "application/octet-stream"
      }
    } else if (!INLINE_IMAGE_TYPES.has(mime)) {
      mime = mime && /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : "application/octet-stream"
    }

    const sha = crypto.createHash("sha256").update(data).digest("hex")
    const dest = this.pathFor(sha)
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      const tmp = `${dest}.${randomId(6)}.tmp`
      fs.writeFileSync(tmp, data)
      fs.renameSync(tmp, dest)
    }
    const row: AttachmentRow = {
      id: randomId(),
      page_id: input.pageId,
      sha256: sha,
      filename: safeFilename(input.filename),
      mime,
      size: data.length,
      width,
      height,
      uploaded_by: input.userId,
      created_at: Date.now(),
    }
    this.db
      .prepare(
        `INSERT INTO attachments (id, page_id, sha256, filename, mime, size, width, height, uploaded_by, created_at)
         VALUES (@id, @page_id, @sha256, @filename, @mime, @size, @width, @height, @uploaded_by, @created_at)`,
      )
      .run(row)
    return toApi(row)
  }
}
