import { Extension, type Editor } from "@tiptap/core"
import type { Node, ResolvedPos } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"

/** Ingredients and steps stay apart, also when nothing is left between them. */
const sameKind = (a: Node, b: Node) => a.attrs.kind === b.attrs.kind

const isChecklist = (node: Node | null | undefined): node is Node => node?.type.name === "taskList"

/**
 * The end of the last line in a list: where the cursor goes when the next line is removed.
 * Null when the list ends with something a line of text can't be added to, such as a photo.
 */
function endOfLastLine(list: Node, listPos: number): number | null {
  let end: number | null = null
  list.descendants((node, pos) => {
    if (node.type.name === "paragraph") end = listPos + 1 + pos + 1 + node.content.size
    else if (node.isTextblock || (node.isBlock && node.isLeaf)) end = null
  })
  return end
}

/** At the start of a checklist right below another one: closes the gap between them. */
function joinWithPreviousList(editor: Editor, $from: ResolvedPos): boolean {
  const listDepth = $from.depth - 2
  if (listDepth < 0 || !isChecklist($from.node(listDepth))) return false
  if ($from.index(listDepth) !== 0 || $from.index(listDepth + 1) !== 0) return false
  const { doc, tr } = editor.state
  const listPos = $from.before(listDepth)
  const previous = doc.resolve(listPos).nodeBefore
  if (!isChecklist(previous) || !sameKind(previous, $from.node(listDepth))) return false
  editor.view.dispatch(tr.join(listPos).scrollIntoView())
  return true
}

/** In a paragraph between two checklists: removes the line and makes them one list. */
function joinListsAround(editor: Editor, $from: ResolvedPos): boolean {
  const paragraph = $from.parent
  if (paragraph.type.name !== "paragraph") return false
  const pos = $from.before()
  const previous = editor.state.doc.resolve(pos).nodeBefore
  const next = editor.state.doc.resolve($from.after()).nodeAfter
  if (!isChecklist(previous) || !isChecklist(next) || !sameKind(previous, next)) return false
  const target = endOfLastLine(previous, pos - previous.nodeSize)
  if (target === null) return false

  const tr = editor.state.tr
  tr.delete(pos, pos + paragraph.nodeSize).join(pos)
  tr.insert(target, paragraph.content)
  tr.setSelection(TextSelection.create(tr.doc, target)).scrollIntoView()
  editor.view.dispatch(tr)
  return true
}

/**
 * Keeps a checklist in one piece when you remove a line from the middle of it.
 *
 * The first Backspace at the start of an item is TipTap's: it takes away the checkbox and leaves a
 * plain line, for writing something between the items. The next one removes that line. TipTap then
 * leaves two checklists with a gap between them; this makes them one list again.
 */
export const ChecklistBackspace = Extension.create({
  name: "checklistBackspace",
  // Before TipTap's own list shortcuts.
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        if (!empty || $from.parentOffset > 0 || !$from.parent.isTextblock) return false
        // Right after typing "[ ] ", Backspace brings those characters back.
        if (editor.commands.undoInputRule()) return true
        return joinWithPreviousList(editor, $from) || joinListsAround(editor, $from)
      },
    }
  },
})
