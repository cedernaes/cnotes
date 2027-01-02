// Exports everything as Markdown files plus attachments in a zip, so the
// household can always take its data elsewhere.
import fs from "node:fs"
import {
  buildTree,
  CONTENT_FIELD,
  contentToMarkdown,
  listPages,
  listPinned,
  pageDocName,
  WORKSPACE_DOC,
  type PageMeta,
  type PublicUser,
  type TreeNode,
} from "@cnotes/shared"
import { zipSync, type Zippable } from "fflate"
import type * as Y from "yjs"
import type { FileStore } from "./files"

export function exportFilename(title: string): string {
  const name = title
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
  return (name || "Untitled").slice(0, 100)
}

/** A quoted string that YAML reads back exactly, whatever it contains. */
function yamlString(s: string): string {
  // JSON strings are valid YAML, except for a few characters YAML wants escaped.
  return JSON.stringify(s).replace(
    /[\u007f-\u009f\ufeff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  )
}

/** The page's metadata as YAML front matter. Leaves out what isn't set. */
export function frontMatter(
  page: PageMeta,
  { pinned, userName }: { pinned: boolean; userName: (id: string) => string | undefined },
): string {
  const lines: string[] = []
  const addString = (key: string, value: string | undefined) => {
    if (value) lines.push(`${key}: ${yamlString(value)}`)
  }
  const addTime = (key: string, ms: number) => {
    const date = new Date(ms)
    if (ms > 0 && !Number.isNaN(date.getTime())) lines.push(`${key}: ${date.toISOString()}`)
  }
  addString("id", page.id)
  addString("title", page.title)
  if (page.type !== "text") addString("type", page.type)
  if (page.icon) addString("icon", page.icon)
  else addString("emoji", page.emoji)
  if (pinned) lines.push("pinned: true")
  if (page.archived) lines.push("archived: true")
  addTime("created", page.createdAt)
  addString("created_by", userName(page.createdBy))
  addTime("updated", page.updatedAt)
  addString("updated_by", userName(page.updatedBy))
  return `---\n${lines.join("\n")}\n---\n`
}

export function buildExport(
  loadDoc: (name: string) => Y.Doc | null,
  files: FileStore,
  users: PublicUser[],
): Uint8Array {
  const zip: Zippable = {}
  const workspace = loadDoc(WORKSPACE_DOC)
  const pages = workspace ? listPages(workspace) : []
  const pinned = new Set(workspace ? listPinned(workspace) : [])
  const userNames = new Map(users.map((u) => [u.id, u.displayName]))
  const attachments = new Map(files.all().map((a) => [a.id, a]))
  const usedAttachments = new Set<string>()

  const attachmentPath = (id: string) => {
    const a = attachments.get(id)
    return a ? `attachments/${id}-${exportFilename(a.filename)}` : null
  }

  const writeLevel = (nodes: TreeNode[], dir: string) => {
    const used = new Set<string>()
    for (const node of nodes) {
      let base = exportFilename(node.page.title)
      for (let i = 2; used.has(base.toLowerCase()); i++)
        base = `${exportFilename(node.page.title)} (${i})`
      used.add(base.toLowerCase())

      const depth = dir ? dir.split("/").length : 0
      const up = "../".repeat(depth)
      const doc = loadDoc(pageDocName(node.page.id))
      const body = doc
        ? contentToMarkdown(doc.getXmlFragment(CONTENT_FIELD), {
            attachmentLink: (id) => {
              const p = attachmentPath(id)
              if (p) usedAttachments.add(id)
              return p ? up + p : null
            },
          })
        : ""
      const header = frontMatter(node.page, {
        pinned: pinned.has(node.page.id),
        userName: (id) => userNames.get(id),
      })
      zip[`${dir ? dir + "/" : ""}${base}.md`] = new TextEncoder().encode(
        body ? `${header}\n${body}` : header,
      )
      if (node.children.length) writeLevel(node.children, `${dir ? dir + "/" : ""}${base}`)
    }
  }
  writeLevel(buildTree(pages, true), "")

  for (const id of usedAttachments) {
    const a = attachments.get(id)!
    if (fs.existsSync(a.path)) zip[attachmentPath(id)!] = [fs.readFileSync(a.path), { level: 0 }]
  }
  if (Object.keys(zip).length === 0) zip["README.md"] = new TextEncoder().encode("No pages yet.\n")
  return zipSync(zip, { level: 6 })
}

export function exportZipName(date = new Date()): string {
  return `cnotes-export-${date.toISOString().slice(0, 10)}.zip`
}
