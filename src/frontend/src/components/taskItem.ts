import { TaskItem as TiptapTaskItem } from "@tiptap/extension-list"
import { TextSelection } from "@tiptap/pm/state"

/**
 * A checklist item whose checkbox only ticks the item.
 *
 * TipTap's own checkbox also focuses the editor. On a phone that opens the keyboard and scrolls
 * to the cursor, which is wherever you last made an edit.
 */
export const TaskItem = TiptapTaskItem.extend({
  addNodeView() {
    const createView = this.parent?.()
    if (!createView) return null
    return (props) => {
      const view = createView(props)
      const { editor, getPos } = props
      const label = (view.dom as HTMLElement).querySelector("label")!
      // The space around the checkbox ticks it too, and must not focus the editor either.
      label.addEventListener("mousedown", (event) => event.preventDefault())
      // Capturing on the label runs before, and instead of, TipTap's listener on the checkbox.
      label.addEventListener(
        "change",
        (event) => {
          if (!editor.isEditable) return
          event.stopPropagation()
          const pos = getPos()
          if (pos === undefined) return
          const { checked } = event.target as HTMLInputElement
          const tr = editor.state.tr.setNodeAttribute(pos, "checked", checked)
          // Continue from this item the next time the editor gets focus, such as from the toolbar.
          // While you're writing, the cursor stays where it is.
          const text = tr.doc.nodeAt(pos)?.firstChild
          if (text && !editor.view.hasFocus()) {
            tr.setSelection(TextSelection.create(tr.doc, pos + text.nodeSize))
          }
          editor.view.dispatch(tr)
        },
        { capture: true },
      )
      return view
    }
  },
})
