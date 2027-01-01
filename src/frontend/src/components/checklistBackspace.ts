import { Extension, type Editor } from "@tiptap/core"
import type { Node, ResolvedPos } from "@tiptap/pm/model"
import { TextSelection } from "@tiptap/pm/state"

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

/** In a checklist item that isn't the first: removes the line and keeps the list in one piece. */
function joinWithPreviousItem(editor: Editor, $from: ResolvedPos): boolean {
  const listDepth = $from.depth - 2
  if (listDepth < 0 || !isChecklist($from.node(listDepth))) return false
  const index = $from.index(listDepth)
  if ($from.index(listDepth + 1) !== 0 || index === 0) return false

  const item = $from.node(listDepth + 1)
  const itemPos = $from.before(listDepth + 1)
  const previous = $from.node(listDepth).child(index - 1)
  const target = endOfLastLine(previous, itemPos - previous.nodeSize)
  if (target === null) return false

  const tr = editor.state.tr
  tr.delete(itemPos, itemPos + item.nodeSize)
  // Anything below the line, such as a nested checklist, moves along.
  const rest = item.content.cut($from.parent.nodeSize)
  const restPos = itemPos - 1
  if (rest.size > 0) {
    tr.insert(restPos, rest)
    if (isChecklist(previous.lastChild) && isChecklist(rest.firstChild)) tr.join(restPos)
  }
  tr.insert(target, $from.parent.content)
  tr.setSelection(TextSelection.create(tr.doc, target)).scrollIntoView()
  editor.view.dispatch(tr)
  return true
}

/** At the start of a checklist right below another one: closes the gap between them. */
function joinWithPreviousList(editor: Editor, $from: ResolvedPos): boolean {
  const listDepth = $from.depth - 2
  if (listDepth < 0 || !isChecklist($from.node(listDepth))) return false
  if ($from.index(listDepth) !== 0 || $from.index(listDepth + 1) !== 0) return false
  const { doc, tr } = editor.state
  const listPos = $from.before(listDepth)
  if (!isChecklist(doc.resolve(listPos).nodeBefore)) return false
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
  if (!isChecklist(previous) || !isChecklist(next)) return false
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
 * Backspace at the start of a checklist item removes the line and continues at the end of the one
 * above.
 *
 * TipTap instead turns the item into a paragraph, which splits the checklist in two. Removing that
 * paragraph as well leaves two checklists with a gap between them. Backspace closes such gaps too.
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
        return (
          joinWithPreviousItem(editor, $from) ||
          joinWithPreviousList(editor, $from) ||
          joinListsAround(editor, $from)
        )
      },
    }
  },
})
