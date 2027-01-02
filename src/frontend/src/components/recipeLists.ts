import type { RecipeListKind } from "@cnotes/shared"
import type { Editor } from "@tiptap/core"
import { TaskList } from "@tiptap/extension-list"
import { Fragment, type Node } from "@tiptap/pm/model"
import { TextSelection, type EditorState } from "@tiptap/pm/state"

/**
 * A checklist that can be a recipe's ingredients or steps.
 *
 * It's an attribute and not a node of its own, because an older version of the app, still open on
 * some device, deletes nodes it doesn't know from the page for everyone.
 */
export const RecipeTaskList = TaskList.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      kind: {
        default: null,
        parseHTML: (element) => {
          const kind = element.getAttribute("data-kind")
          return kind === "ingredients" || kind === "steps" ? kind : null
        },
        renderHTML: ({ kind }) => (kind ? { "data-kind": kind as string } : {}),
      },
    }
  },
})

const LISTS = ["taskList", "bulletList", "orderedList"]

/** The list at the cursor, not counting lists inside its items. */
function outerList(state: EditorState): { node: Node; pos: number } | null {
  const { $from } = state.selection
  for (let depth = 1; depth <= $from.depth; depth++) {
    const node = $from.node(depth)
    if (LISTS.includes(node.type.name)) return { node, pos: $from.before(depth) }
  }
  return null
}

export function activeRecipeList(editor: Editor): RecipeListKind | null {
  return (outerList(editor.state)?.node.attrs.kind as RecipeListKind | null | undefined) ?? null
}

/**
 * What the Ingredients and Steps buttons do. A list without a kind, or the lines at the cursor,
 * become such a list. In a list of the other kind, a new list starts below it. Pressed again, the
 * list becomes a plain checklist.
 */
export function toggleRecipeList(editor: Editor, kind: RecipeListKind) {
  const { state } = editor
  const { schema, selection, tr } = state
  const { taskList, taskItem, paragraph } = schema.nodes
  if (!taskList || !taskItem || !paragraph) return
  const item = (content?: Fragment) => taskItem.create(null, content ?? paragraph.create())

  const list = outerList(state)
  if (list && list.node.type === taskList && list.node.attrs.kind === kind) {
    tr.setNodeAttribute(list.pos, "kind", null)
  } else if (list && !list.node.attrs.kind) {
    const items: Node[] = []
    list.node.forEach((child) => {
      items.push(child.type === taskItem ? child : item(child.content))
    })
    tr.replaceWith(
      list.pos,
      list.pos + list.node.nodeSize,
      taskList.create({ kind }, Fragment.from(items)),
    )
    // Every line is where it was, and so is the cursor.
    tr.setSelection(TextSelection.create(tr.doc, selection.from, selection.to))
  } else {
    const from = selection.$from.before(1)
    const to = selection.$to.after(1)
    const lines: Node[] = []
    state.doc.nodesBetween(from, to, (node, _pos, parent) => {
      if (parent === state.doc) lines.push(node)
      return false
    })
    if (!list && lines.every((line) => line.type === paragraph)) {
      const items = lines.map((line) => item(Fragment.from(line)))
      tr.replaceWith(from, to, taskList.create({ kind }, items))
      // The list and its first item start before the line.
      tr.setSelection(TextSelection.create(tr.doc, selection.from + 2))
    } else {
      const below = list ? list.pos + list.node.nodeSize : to
      tr.insert(below, taskList.create({ kind }, item()))
      tr.setSelection(TextSelection.create(tr.doc, below + 3))
    }
  }
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}
