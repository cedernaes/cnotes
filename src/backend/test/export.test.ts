import type { PageMeta } from "@cnotes/shared"
import { describe, expect, it } from "vitest"
import { frontMatter } from "../src/export"

const page: PageMeta = {
  id: "groceries01",
  type: "text",
  title: "Groceries",
  icon: "",
  emoji: "",
  parentId: null,
  order: "a0",
  archived: false,
  archivedAt: 0,
  createdAt: 0,
  createdBy: "",
  updatedAt: 0,
  updatedBy: "",
  openTasks: 0,
  progress: null,
}
const names: Record<string, string> = { u1: "Alex", u2: "Kim" }
const userName = (id: string) => names[id]

describe("front matter", () => {
  it("holds all the page's metadata", () => {
    const full: PageMeta = {
      ...page,
      type: "recipe",
      icon: "milk",
      emoji: "🛒",
      archived: true,
      createdAt: Date.UTC(2027, 0, 1, 12),
      createdBy: "u1",
      updatedAt: Date.UTC(2027, 0, 2, 8, 30),
      updatedBy: "u2",
    }
    expect(frontMatter(full, { pinned: true, userName })).toBe(
      `---
id: "groceries01"
title: "Groceries"
type: "recipe"
icon: "milk"
pinned: true
archived: true
created: 2027-01-01T12:00:00.000Z
created_by: "Alex"
updated: 2027-01-02T08:30:00.000Z
updated_by: "Kim"
---
`,
    )
  })

  it("leaves out what isn't set or can't be read", () => {
    const sparse = { ...page, updatedAt: 1e300, updatedBy: "gone" }
    expect(frontMatter(sparse, { pinned: false, userName })).toBe(
      '---\nid: "groceries01"\ntitle: "Groceries"\n---\n',
    )
  })

  it("keeps the emoji of pages without an icon", () => {
    expect(frontMatter({ ...page, emoji: "🛒" }, { pinned: false, userName })).toContain(
      'emoji: "🛒"\n',
    )
  })

  it("quotes titles so they can't break the YAML", () => {
    const title = 'Kök: "nya" \\ # 1\n---\u0085'
    expect(frontMatter({ ...page, title }, { pinned: false, userName })).toContain(
      String.raw`title: "Kök: \"nya\" \\ # 1\n---\u0085"` + "\n",
    )
  })
})
