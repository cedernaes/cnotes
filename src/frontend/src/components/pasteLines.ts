import { Extension } from "@tiptap/core"
import { Fragment, Slice, type Node, type Schema } from "@tiptap/pm/model"
import { Plugin } from "@tiptap/pm/state"

const isLineBreak = (node: Node) => node.type.name === "hardBreak"
const isListItem = (node: Node) => node.type.name === "listItem" || node.type.name === "taskItem"

/** One block per line of text. Empty lines are left out, as they only separate the others. */
function splitBlock(block: Node): Node[] {
  const lines: Node[][] = [[]]
  block.forEach((node) => {
    if (isLineBreak(node)) lines.push([])
    else lines.at(-1)!.push(node)
  })
  const filled = lines.filter((line) => line.length)
  if (lines.length === 1 || !filled.length) return [block]
  return filled.map((line) => block.copy(Fragment.from(line)))
}

/** One item per line of a list item's text. What's below the text, such as a sublist, goes last. */
function splitListItem(item: Node): Node[] {
  const text = item.firstChild
  if (!text?.isTextblock) return [item]
  const lines = splitBlock(text).map((line) => [line])
  lines.at(-1)!.push(...splitLines(item.content.cut(text.nodeSize)).content)
  return lines.map((blocks) => item.copy(Fragment.from(blocks)))
}

/** Turns line breaks inside paragraphs, headings and list items into separate ones. */
export function splitLines(content: Fragment): Fragment {
  const blocks: Node[] = []
  content.forEach((node) => {
    if (node.isTextblock) blocks.push(...splitBlock(node))
    else if (isListItem(node)) blocks.push(...splitListItem(node))
    else if (node.isLeaf) blocks.push(node)
    else blocks.push(node.copy(splitLines(node.content)))
  })
  return Fragment.from(blocks)
}

function splitPastedLines(slice: Slice, schema: Schema): Slice {
  let { content, openStart, openEnd } = slice
  // Lines without a paragraph around them, such as "one<br>two".
  if (content.firstChild?.isInline) {
    let hasBreak = false
    content.forEach((node) => (hasBreak ||= isLineBreak(node)))
    if (!hasBreak) return slice
    content = Fragment.from(schema.nodes.paragraph!.create(null, content))
    openStart = openEnd = 1
  }
  return new Slice(splitLines(content), openStart, openEnd)
}

/**
 * Puts an empty line between a list and unindented text right below it. Markdown otherwise reads
 * that text as a part of the last item. Leaves code blocks as they are.
 */
export function separateTextFromLists(markdown: string): string {
  return markdown.replace(
    /^```[^]*?^```|^([ \t]*(?:[-*+]|\d+[.)])[ \t].*)\n(?=\S)(?!(?:[-*+]|\d+[.)])[ \t])/gm,
    (match, item?: string) => (item === undefined ? match : `${item}\n\n`),
  )
}

/**
 * Makes each line of pasted text its own paragraph. Many apps and web pages put line breaks inside
 * one paragraph, and then making the first line a heading would make all of them headings.
 */
export const PasteLines = Extension.create({
  name: "pasteLines",
  addProseMirrorPlugins() {
    const { schema } = this.editor
    return [new Plugin({ props: { transformPasted: (slice) => splitPastedLines(slice, schema) } })]
  },
})
