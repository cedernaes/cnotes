import { describe, expect, it } from "vitest"
import * as Y from "yjs"
import {
  buildTree,
  isSelfOrDescendant,
  listPages,
  listPinned,
  pagePath,
  pagesMap,
  parseDocName,
  pinnedMap,
  stampArchived,
  type PageMeta,
} from "./docs"

function page(id: string, parentId: string | null, extra: Partial<PageMeta> = {}): PageMeta {
  return {
    id,
    type: "text",
    title: id,
    icon: "",
    emoji: "",
    parentId,
    order: "a0",
    archived: false,
    archivedAt: 0,
    createdAt: 0,
    createdBy: "",
    updatedAt: 0,
    updatedBy: "",
    openTasks: 0,
    progress: null,
    ...extra,
  }
}

const ids = (nodes: ReturnType<typeof buildTree>): unknown =>
  nodes.map((n) => (n.children.length ? [n.page.id, ids(n.children)] : n.page.id))

describe("parseDocName", () => {
  it("accepts workspace and page names only", () => {
    expect(parseDocName("workspace")).toEqual({ kind: "workspace" })
    expect(parseDocName("page:abcdefgh12")).toEqual({ kind: "page", pageId: "abcdefgh12" })
    expect(parseDocName("page:../../etc")).toBeNull()
    expect(parseDocName("other")).toBeNull()
  })
})

describe("buildTree", () => {
  it("nests and sorts by order then title", () => {
    const tree = buildTree([
      page("b", null, { order: "a1" }),
      page("a", null, { order: "a0" }),
      page("c", "a", { title: "zeta" }),
      page("d", "a", { title: "alpha" }),
    ])
    expect(ids(tree)).toEqual([["a", ["d", "c"]], "b"])
  })

  it("shows orphans and children of archived pages at the top", () => {
    const tree = buildTree([
      page("a", "missing"),
      page("x", null, { archived: true }),
      page("y", "x"),
    ])
    expect(ids(tree)).toEqual(["a", "y"])
  })

  it("breaks cycles from concurrent moves without losing pages", () => {
    const tree = buildTree([page("a", "b"), page("b", "a"), page("c", "b")])
    const all: string[] = []
    const walk = (n: ReturnType<typeof buildTree>) =>
      n.forEach((x) => {
        all.push(x.page.id)
        walk(x.children)
      })
    walk(tree)
    expect(all.sort()).toEqual(["a", "b", "c"])
  })
})

describe("tree helpers", () => {
  const pages = [page("a", null), page("b", "a"), page("c", "b")]
  it("detects descendants", () => {
    expect(isSelfOrDescendant(pages, "a", "c")).toBe(true)
    expect(isSelfOrDescendant(pages, "c", "a")).toBe(false)
    expect(isSelfOrDescendant(pages, "a", "a")).toBe(true)
  })
  it("builds breadcrumbs", () => {
    expect(pagePath(pages, "c").map((p) => p.id)).toEqual(["a", "b", "c"])
  })
})

describe("workspace doc", () => {
  it("reads pages and pins", () => {
    const doc = new Y.Doc()
    const entry = new Y.Map<unknown>()
    pagesMap(doc).set("page12345", entry)
    entry.set("title", "Shopping")
    entry.set("openTasks", 3)
    pinnedMap(doc).set("page12345", "a1")
    pinnedMap(doc).set("other1234", "a0")
    expect(listPages(doc)).toMatchObject([
      { id: "page12345", type: "text", title: "Shopping", openTasks: 3 },
    ])
    entry.set("type", "recipe")
    expect(listPages(doc)).toMatchObject([{ type: "recipe", openTasks: 0 }])
    entry.set("type", "from a newer version")
    expect(listPages(doc)).toMatchObject([{ type: "text", openTasks: 3 }])
    expect(listPinned(doc)).toEqual(["other1234", "page12345"])
  })
})

describe("stampArchived", () => {
  it("keeps the first time a page was seen archived, until it is restored", () => {
    const doc = new Y.Doc()
    const entry = new Y.Map<unknown>()
    pagesMap(doc).set("page0001", entry)
    const archivedAt = () => listPages(doc)[0]!.archivedAt

    stampArchived(doc, 1000)
    expect(archivedAt()).toBe(0)
    entry.set("archived", true)
    stampArchived(doc, 2000)
    stampArchived(doc, 3000)
    expect(archivedAt()).toBe(2000)
    entry.set("archived", false)
    stampArchived(doc, 4000)
    expect(archivedAt()).toBe(0)
  })
})
