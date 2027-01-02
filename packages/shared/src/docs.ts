// Shape of the Yjs documents shared by the web app and the server.
import * as Y from "yjs"
import type { RecipeProgress } from "./content"
import { toPageType, type PageType } from "./pageTypes"

/** The single workspace document: page tree, titles, icons and pins. */
export const WORKSPACE_DOC = "workspace"
/** Field in a page document that holds the TipTap/ProseMirror content. */
export const CONTENT_FIELD = "content"

/** Archived pages are deleted permanently after this many days. */
export const ARCHIVE_DAYS = 30

const PAGE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/

export function isPageId(id: string): boolean {
  return PAGE_ID_RE.test(id)
}

export function pageDocName(pageId: string): string {
  return `page:${pageId}`
}

export type DocRef = { kind: "workspace" } | { kind: "page"; pageId: string }

export function parseDocName(name: string): DocRef | null {
  if (name === WORKSPACE_DOC) return { kind: "workspace" }
  if (name.startsWith("page:")) {
    const pageId = name.slice(5)
    if (isPageId(pageId)) return { kind: "page", pageId }
  }
  return null
}

export interface PageMeta {
  id: string
  type: PageType
  title: string
  /** Name of the icon shown with the title (see the web app's pageIcons.ts); empty when not set. */
  icon: string
  /** What pages had before icons. Shown as the matching icon until one is picked. */
  emoji: string
  parentId: string | null
  /** Fractional index string; sorts siblings. */
  order: string
  archived: boolean
  /** When the server first saw the page as archived; 0 when it isn't, or not yet known. */
  archivedAt: number
  createdAt: number
  createdBy: string
  updatedAt: number
  updatedBy: string
  /** Number of unchecked checklist items, maintained by the clients. Always 0 for recipes. */
  openTasks: number
  /** How far along a recipe is, and when that last changed. Null for other pages. */
  progress: (RecipeProgress & { at: number }) | null
}

export type PageEntry = Y.Map<unknown>

export function pagesMap(doc: Y.Doc): Y.Map<PageEntry> {
  return doc.getMap<PageEntry>("pages")
}

/** pageId -> order string. A map (not an array) so concurrent pins never duplicate. */
export function pinnedMap(doc: Y.Doc): Y.Map<string> {
  return doc.getMap<string>("pinned")
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback
}
function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0
}

function readProgress(value: unknown): PageMeta["progress"] {
  if (typeof value !== "object" || value === null) return null
  const p = value as Record<string, unknown>
  return {
    steps: num(p.steps),
    stepsDone: num(p.stepsDone),
    ingredients: num(p.ingredients),
    ingredientsDone: num(p.ingredientsDone),
    at: num(p.at),
  }
}

export function readPage(id: string, entry: PageEntry): PageMeta {
  const type = toPageType(entry.get("type"))
  const parentId = entry.get("parentId")
  return {
    id,
    type,
    title: str(entry.get("title")),
    icon: str(entry.get("icon")),
    emoji: str(entry.get("emoji")),
    parentId: typeof parentId === "string" && parentId ? parentId : null,
    order: str(entry.get("order"), "a0"),
    archived: entry.get("archived") === true,
    archivedAt: num(entry.get("archivedAt")),
    createdAt: num(entry.get("createdAt")),
    createdBy: str(entry.get("createdBy")),
    updatedAt: num(entry.get("updatedAt")),
    updatedBy: str(entry.get("updatedBy")),
    // A recipe is used again and again, so what isn't ticked in it is nothing left to do. The
    // stored number is kept, for when the page gets another type.
    openTasks: type === "recipe" ? 0 : num(entry.get("openTasks")),
    progress: type === "recipe" ? readProgress(entry.get("progress")) : null,
  }
}

export function listPages(doc: Y.Doc): PageMeta[] {
  const out: PageMeta[] = []
  pagesMap(doc).forEach((entry, id) => {
    if (entry instanceof Y.Map) out.push(readPage(id, entry))
  })
  return out
}

/**
 * Notes when pages were archived. Only the server does this, so that a device with a wrong clock
 * can't shorten the time a page stays in the archive.
 */
export function stampArchived(doc: Y.Doc, now: number) {
  doc.transact(() => {
    pagesMap(doc).forEach((entry) => {
      if (!(entry instanceof Y.Map)) return
      if (entry.get("archived") !== true) {
        if (entry.has("archivedAt")) entry.delete("archivedAt")
      } else if (!num(entry.get("archivedAt"))) entry.set("archivedAt", now)
    })
  })
}

export function listPinned(doc: Y.Doc): string[] {
  return [...pinnedMap(doc).entries()]
    .sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0].localeCompare(b[0])))
    .map(([id]) => id)
}

type SortKeys = Pick<PageMeta, "id" | "title" | "order">

export function compareSiblings(a: SortKeys, b: SortKeys): number {
  if (a.order !== b.order) return a.order < b.order ? -1 : 1
  return a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
}

export interface TreeNode {
  page: PageMeta
  children: TreeNode[]
}

/**
 * Builds the page tree. Pages whose parent is missing, archived (when
 * `includeArchived` is false) or part of a cycle (possible after two
 * offline moves) are shown at the top level, so nothing ever disappears.
 */
export function buildTree(pages: PageMeta[], includeArchived = false): TreeNode[] {
  const visible = pages.filter((p) => includeArchived || !p.archived)
  const byId = new Map(visible.map((p) => [p.id, p]))
  const effectiveParent = new Map<string, string | null>()
  for (const p of visible) {
    let parent = p.parentId && byId.has(p.parentId) ? p.parentId : null
    // Walk up; if we come back to p, there is a cycle: detach p.
    const seen = new Set<string>([p.id])
    let cur = parent
    while (cur) {
      if (seen.has(cur)) {
        parent = null
        break
      }
      seen.add(cur)
      const next = byId.get(cur)?.parentId ?? null
      cur = next && byId.has(next) ? next : null
    }
    effectiveParent.set(p.id, parent)
  }
  const nodes = new Map(visible.map((p) => [p.id, { page: p, children: [] as TreeNode[] }]))
  const roots: TreeNode[] = []
  for (const p of visible) {
    const node = nodes.get(p.id)!
    const parent = effectiveParent.get(p.id)
    if (parent) nodes.get(parent)!.children.push(node)
    else roots.push(node)
  }
  const sort = (list: TreeNode[]) => {
    list.sort((a, b) => compareSiblings(a.page, b.page))
    list.forEach((n) => sort(n.children))
  }
  sort(roots)
  // A cycle where every member was detached is fine; a cycle where one member
  // kept a parent inside the cycle would be unreachable. Re-attach those.
  const reachable = new Set<string>()
  const mark = (list: TreeNode[]) =>
    list.forEach((n) => {
      reachable.add(n.page.id)
      mark(n.children)
    })
  mark(roots)
  for (const p of visible) {
    if (!reachable.has(p.id)) {
      const node = nodes.get(p.id)!
      roots.push(node)
      mark([node])
    }
  }
  return roots
}

/** True if `id` is `ancestorId` or lies below it. Cycle-safe. */
export function isSelfOrDescendant(pages: PageMeta[], ancestorId: string, id: string): boolean {
  const byId = new Map(pages.map((p) => [p.id, p]))
  const seen = new Set<string>()
  let cur: string | null = id
  while (cur && !seen.has(cur)) {
    if (cur === ancestorId) return true
    seen.add(cur)
    cur = byId.get(cur)?.parentId ?? null
  }
  return false
}

/** Breadcrumb from the top level down to (and including) the page. */
export function pagePath(pages: PageMeta[], id: string): PageMeta[] {
  const byId = new Map(pages.map((p) => [p.id, p]))
  const out: PageMeta[] = []
  const seen = new Set<string>()
  let cur = byId.get(id)
  while (cur && !seen.has(cur.id)) {
    out.unshift(cur)
    seen.add(cur.id)
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  }
  return out
}
