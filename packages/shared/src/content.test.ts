import { describe, expect, it } from "vitest"
import * as Y from "yjs"
import { attachmentIds, contentToMarkdown, contentToText, countTasks } from "./content"

type Spec =
  | string
  | { text: string; marks?: Record<string, unknown> }[]
  | [string, Record<string, unknown>, ...Child[]]
type Child = Spec

function el(name: string, attrs: Record<string, unknown> = {}, ...kids: Child[]): Y.XmlElement {
  const e = new Y.XmlElement(name)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v as string)
  e.insert(0, kids.map(toNode))
  return e
}

function toNode(c: Child): Y.XmlElement | Y.XmlText {
  if (typeof c === "string") return new Y.XmlText(c)
  if (Array.isArray(c) && typeof c[0] === "string") {
    const [name, attrs, ...kids] = c as [string, Record<string, unknown>, ...Child[]]
    return el(name, attrs, ...kids)
  }
  const t = new Y.XmlText()
  let pos = 0
  for (const part of c as { text: string; marks?: Record<string, unknown> }[]) {
    t.insert(pos, part.text, part.marks ?? {})
    pos += part.text.length
  }
  return t
}

function fragment(...blocks: Child[]): Y.XmlFragment {
  const doc = new Y.Doc()
  const f = doc.getXmlFragment("content")
  f.insert(0, blocks.map(toNode))
  return f
}

const sample = () =>
  fragment(
    ["heading", { level: 2 }, "Week 48"],
    [
      "paragraph",
      {},
      [
        { text: "Buy " },
        { text: "milk", marks: { bold: {} } },
        { text: " and " },
        { text: "site", marks: { link: { href: "https://ica.se" } } },
      ],
    ],
    [
      "taskList",
      {},
      ["taskItem", { checked: false }, ["paragraph", {}, "Mjölk"]],
      ["taskItem", { checked: true }, ["paragraph", {}, "Bröd"]],
      ["taskItem", { checked: false }, ["paragraph", {}]],
    ],
    [
      "bulletList",
      {},
      [
        "listItem",
        {},
        ["paragraph", {}, "one"],
        ["bulletList", {}, ["listItem", {}, ["paragraph", {}, "nested"]]],
      ],
    ],
    ["image", { src: "/api/files/att123", alt: "Receipt" }],
    ["fileAttachment", { id: "att456", filename: "Manual.pdf", size: 10 }],
  )

describe("content helpers", () => {
  it("extracts plain text for search", () => {
    const text = contentToText(sample())
    expect(text).toContain("Week 48")
    expect(text).toContain("Buy milk and site")
    expect(text).toContain("Mjölk")
    expect(text).toContain("nested")
    expect(text).toContain("Manual.pdf")
  })

  it("counts open and done tasks", () => {
    expect(countTasks(sample())).toEqual({ open: 1, done: 1 })
  })

  it("finds attachment ids", () => {
    expect(attachmentIds(sample()).sort()).toEqual(["att123", "att456"])
  })

  it("exports Markdown", () => {
    const md = contentToMarkdown(sample(), {
      attachmentLink: (id) => `attachments/${id}.bin`,
    })
    expect(md).toBe(
      [
        "## Week 48",
        "",
        "Buy **milk** and [site](https://ica.se)",
        "",
        "- [ ] Mjölk",
        "- [x] Bröd",
        "- [ ] ",
        "",
        "- one",
        "",
        "  - nested",
        "",
        "![Receipt](attachments/att123.bin)",
        "",
        "[Manual.pdf](attachments/att456.bin)",
        "",
      ].join("\n"),
    )
  })

  it("keeps angle brackets that are part of the text", () => {
    const f = fragment(
      ["paragraph", {}, "if a < b and c > d"],
      ["codeBlock", { language: "html" }, "<script>alert(1)</script>"],
    )
    expect(contentToText(f)).toBe("if a < b and c > d\n<script>alert(1)</script>")
    expect(contentToMarkdown(f)).toBe(
      "if a \\< b and c \\> d\n\n```html\n<script>alert(1)</script>\n```\n",
    )
  })

  it("leaves mark attributes out of plain text", () => {
    const f = fragment([
      "paragraph",
      {},
      [{ text: "site", marks: { link: { href: 'https://ica.se/?q=">' } } }],
    ])
    expect(contentToText(f)).toBe("site")
  })

  it("escapes Markdown characters in text", () => {
    expect(contentToMarkdown(fragment(["paragraph", {}, "2 * 3 = [6]"]))).toBe(
      "2 \\* 3 = \\[6\\]\n",
    )
  })
})
