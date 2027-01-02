import { expect, it } from "vitest"
import * as Y from "yjs"
import { contentToMarkdown } from "./content"
import { CONTENT_FIELD } from "./docs"
import { PAGE_TYPES } from "./pageTypes"
import { isStartContent, setStartContent } from "./startContent"

it("knows a page nobody has written on, whatever its type", () => {
  const doc = new Y.Doc()
  const content = doc.getXmlFragment(CONTENT_FIELD)
  expect(isStartContent(doc)).toBe(true)
  for (const type of PAGE_TYPES) {
    setStartContent(doc, type)
    expect(isStartContent(doc)).toBe(true)
  }
  expect(contentToMarkdown(content)).toBe("## Ingredients\n\n- [ ] \n\n## Steps\n\n- [ ]\n")

  // The editor keeps an empty line at the end.
  content.push([new Y.XmlElement("paragraph")])
  expect(isStartContent(doc)).toBe(true)
  const line = new Y.XmlElement("paragraph")
  line.insert(0, [new Y.XmlText("Salt")])
  content.push([line])
  expect(isStartContent(doc)).toBe(false)
})

it("doesn't take a photo for an empty page", () => {
  const doc = new Y.Doc()
  const image = new Y.XmlElement("image")
  image.setAttribute("src", "/api/files/abc")
  doc.getXmlFragment(CONTENT_FIELD).push([image])
  expect(isStartContent(doc)).toBe(false)
})
