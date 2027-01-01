import { Extension } from "@tiptap/core"
import { Fragment, Slice, type Node, type Schema } from "@tiptap/pm/model"
import { Plugin, TextSelection } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"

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
 * Pastes several blocks while the cursor is in a list. ProseMirror would put them all inside the
 * current item. Plain lines become an item each instead, and anything else, such as headings,
 * goes below the item without being indented. Returns false to leave the paste to ProseMirror.
 */
export function pasteInList(view: EditorView, slice: Slice): boolean {
  const { $from, $to } = view.state.selection
  let itemDepth = $from.depth
  while (itemDepth > 0 && !isListItem($from.node(itemDepth))) itemDepth--
  if (itemDepth === 0 || $from.parent.type.spec.code) return false
  const isEmptyLine = (node: Node) => node.type.name === "paragraph" && !node.content.size
  const blocks = slice.content.content.filter((node) => !isEmptyLine(node))
  if (blocks.length < 2) return false

  const { tr } = view.state
  const itemType = $from.node(itemDepth).type
  if (blocks.every((node) => node.type.name === "paragraph")) {
    const items = blocks.map((node) => itemType.create(null, node))
    // Open at both ends: the text around the cursor joins the first and the last line.
    tr.replaceSelection(new Slice(Fragment.from(items), 2, 2))
  } else {
    // Only from the end of an item, where nothing of it would end up on the wrong side.
    let outer = 1
    while (!isListItem($from.node(outer))) outer++
    if (!$to.sameParent($from) || $to.pos !== $from.end()) return false
    if ($from.pos + ($from.depth - outer) + 1 !== $from.after(outer)) return false
    tr.deleteSelection()
    const $cursor = tr.selection.$from
    const list = $cursor.node(outer - 1)
    const isLast = $cursor.index(outer - 1) === list.childCount - 1
    const itemEnd = $cursor.after(outer)
    if (!isLast) tr.split(itemEnd)
    let pos = itemEnd + 1
    // An empty item was only the place to paste in.
    if (!$cursor.node(outer).textContent && $cursor.node(outer).childCount === 1) {
      const from = list.childCount === 1 || $cursor.index(outer - 1) === 0 ? outer - 1 : outer
      const start = $cursor.before(from)
      const end = from === outer ? itemEnd : pos
      tr.delete(start, end)
      pos -= end - start
    }
    const content = Fragment.from(blocks)
    tr.insert(pos, content)
    tr.setSelection(TextSelection.near(tr.doc.resolve(pos + content.size), -1))
  }
  view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"))
  return true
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
