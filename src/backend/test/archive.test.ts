import fs from "node:fs"
import {
  ARCHIVE_DAYS,
  CONTENT_FIELD,
  listPages,
  listPinned,
  pageDocName,
  pagesMap,
  pinnedMap,
  WORKSPACE_DOC,
} from "@cnotes/shared"
import { afterEach, beforeEach, expect, it } from "vitest"
import * as Y from "yjs"
import { makeApp, type TestApp } from "./helpers"

const DAY = 24 * 60 * 60 * 1000
const now = Date.now()

let app: TestApp
let cleanup: () => Promise<void>

beforeEach(async () => {
  ;({ app, cleanup } = await makeApp())
})
afterEach(() => cleanup())

function storePage(id: string, text: string, attachments: string[] = []) {
  const doc = new Y.Doc()
  const p = new Y.XmlElement("paragraph")
  p.insert(0, [new Y.XmlText(text)])
  const files = attachments.map((a) => {
    const el = new Y.XmlElement("fileAttachment")
    el.setAttribute("id", a)
    return el
  })
  doc.getXmlFragment(CONTENT_FIELD).insert(0, [p, ...files])
  app.cnotes.sync.store(pageDocName(id), doc, null)
}

/** Stores a workspace; `archivedDaysAgo` is null for pages that aren't archived. */
function storeWorkspace(
  pages: Record<string, { archivedDaysAgo: number | null; parentId?: string }>,
) {
  const doc = new Y.Doc()
  for (const [id, { archivedDaysAgo, parentId }] of Object.entries(pages)) {
    const entry = new Y.Map<unknown>()
    pagesMap(doc).set(id, entry)
    entry.set("title", id)
    entry.set("parentId", parentId ?? null)
    entry.set("archived", archivedDaysAgo !== null)
    if (archivedDaysAgo !== null) entry.set("archivedAt", now - archivedDaysAgo * DAY)
    pinnedMap(doc).set(id, "a0")
  }
  app.cnotes.sync.store(WORKSPACE_DOC, doc, null)
}

const workspace = () => app.cnotes.sync.loadStored(WORKSPACE_DOC)!
const pageIds = () =>
  listPages(workspace())
    .map((p) => p.id)
    .sort()
const upload = (pageId: string, content: string) =>
  app.cnotes.files.save({
    pageId,
    filename: "manual.pdf",
    mime: "application/pdf",
    data: Buffer.from(content),
    userId: "sara",
  })
const count = (sql: string, ...args: string[]) =>
  (app.cnotes.db.prepare(`SELECT count(*) AS n FROM ${sql}`).get(...args) as { n: number }).n

it("deletes pages archived long enough ago, and nothing else", async () => {
  storeWorkspace({
    "expired-page": { archivedDaysAgo: ARCHIVE_DAYS },
    "subpage-of-it": { archivedDaysAgo: null, parentId: "expired-page" },
    "recent-page": { archivedDaysAgo: ARCHIVE_DAYS - 1 },
    "normal-page": { archivedDaysAgo: null },
  })
  for (const id of pageIds()) storePage(id, `text of ${id}`)

  await app.cnotes.archive.tick(now)

  expect(pageIds()).toEqual(["normal-page", "recent-page", "subpage-of-it"])
  expect(listPinned(workspace())).not.toContain("expired-page")
  expect(count("documents WHERE name = ?", pageDocName("expired-page"))).toBe(0)
  expect(count("pages WHERE id = ?", "expired-page")).toBe(0)
  expect(count("search_fts WHERE page_id = ?", "expired-page")).toBe(0)
  expect(count("documents WHERE name LIKE 'page:%'")).toBe(3)
})

it("gives pages without a known time the full time from now", async () => {
  const doc = new Y.Doc()
  const entry = new Y.Map<unknown>()
  pagesMap(doc).set("old-page", entry)
  entry.set("archived", true)
  // As stored by a version that didn't note the time.
  app.cnotes.db
    .prepare("INSERT INTO documents (name, state, updated_at) VALUES (?, ?, 0)")
    .run(WORKSPACE_DOC, Buffer.from(Y.encodeStateAsUpdate(doc)))

  await app.cnotes.archive.tick(now)
  expect(listPages(workspace())[0]!.archivedAt).toBe(now)
  await app.cnotes.archive.tick(now + ARCHIVE_DAYS * DAY - 1)
  expect(pageIds()).toEqual(["old-page"])
  await app.cnotes.archive.tick(now + ARCHIVE_DAYS * DAY)
  expect(pageIds()).toEqual([])
})

it("ignores content that a device sends for a deleted page", async () => {
  storeWorkspace({ "expired-page": { archivedDaysAgo: ARCHIVE_DAYS } })
  await app.cnotes.archive.tick(now)
  storePage("expired-page", "late edit")
  expect(count("documents WHERE name = ?", pageDocName("expired-page"))).toBe(0)
  expect(count("pages")).toBe(0)
})

it("deletes attachments, except those another page uses", async () => {
  const gone = await upload("expired-page", "only here")
  const copied = await upload("expired-page", "pasted into another page")
  const same = await upload("expired-page", "uploaded twice")
  const twin = await upload("normal-page", "uploaded twice")
  const gonePath = app.cnotes.files.get(gone.id)!.path
  storeWorkspace({
    "expired-page": { archivedDaysAgo: ARCHIVE_DAYS },
    "normal-page": { archivedDaysAgo: null },
  })
  storePage("expired-page", "a", [gone.id, copied.id, same.id])
  storePage("normal-page", "b", [copied.id, twin.id])

  await app.cnotes.archive.tick(now)

  expect(app.cnotes.files.get(gone.id)).toBeNull()
  expect(fs.existsSync(gonePath)).toBe(false)
  expect(app.cnotes.files.get(copied.id)).toMatchObject({ pageId: "normal-page" })
  expect(fs.existsSync(app.cnotes.files.get(copied.id)!.path)).toBe(true)
  expect(app.cnotes.files.get(same.id)).toBeNull()
  expect(fs.existsSync(app.cnotes.files.get(twin.id)!.path)).toBe(true)
})
