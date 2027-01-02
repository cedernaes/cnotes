// What a new page of each type starts with.
import * as Y from "yjs"
import { attachmentIds, contentToMarkdown } from "./content"
import { CONTENT_FIELD } from "./docs"
import { PAGE_TYPES, type PageType, type RecipeListKind } from "./pageTypes"

function element(
  name: string,
  attrs: Record<string, string | number | boolean>,
  ...content: (Y.XmlElement | Y.XmlText)[]
) {
  const el = new Y.XmlElement<Record<string, string | number | boolean>>(name)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  el.insert(0, content)
  return el as unknown as Y.XmlElement
}

const checklist = (attrs: { kind?: RecipeListKind } = {}) =>
  element("taskList", attrs, element("taskItem", { checked: false }, element("paragraph", {})))

const heading = (text: string) => element("heading", { level: 2 }, new Y.XmlText(text))

const START: Record<PageType, () => Y.XmlElement[]> = {
  text: () => [],
  todo: () => [checklist()],
  recipe: () => [
    heading("Ingredients"),
    checklist({ kind: "ingredients" }),
    heading("Steps"),
    checklist({ kind: "steps" }),
  ],
}

/** Replaces everything on the page with what a new page of this type starts with. */
export function setStartContent(doc: Y.Doc, type: PageType) {
  const fragment = doc.getXmlFragment(CONTENT_FIELD)
  doc.transact(() => {
    fragment.delete(0, fragment.length)
    fragment.insert(0, START[type]())
  })
}

const START_MARKDOWN = new Set(
  PAGE_TYPES.map((type) => {
    const doc = new Y.Doc()
    setStartContent(doc, type)
    return contentToMarkdown(doc.getXmlFragment(CONTENT_FIELD))
  }),
)

/** True while nothing has been written on the page: it's empty, or as a new page starts. */
export function isStartContent(doc: Y.Doc): boolean {
  const fragment = doc.getXmlFragment(CONTENT_FIELD)
  return !attachmentIds(fragment).length && START_MARKDOWN.has(contentToMarkdown(fragment))
}
