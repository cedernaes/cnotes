// Exports everything as Markdown files plus attachments in a zip, so the
// household can always take its data elsewhere.
import fs from "node:fs"
import {
  buildTree,
  CONTENT_FIELD,
  contentToMarkdown,
  listPages,
  pageDocName,
  WORKSPACE_DOC,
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

export function buildExport(loadDoc: (name: string) => Y.Doc | null, files: FileStore): Uint8Array {
  const zip: Zippable = {}
  const workspace = loadDoc(WORKSPACE_DOC)
  const pages = workspace ? listPages(workspace) : []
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
      const { emoji, title, archived } = node.page
      const heading = `# ${emoji ? `${emoji} ` : ""}${title}\n\n`
      const header = archived ? `${heading}_Archived_\n\n` : heading
      zip[`${dir ? dir + "/" : ""}${base}.md`] = new TextEncoder().encode(header + body)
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
