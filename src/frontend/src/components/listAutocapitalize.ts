import { Extension } from "@tiptap/core"
import type { ResolvedPos } from "@tiptap/pm/model"
import { Plugin } from "@tiptap/pm/state"
import type { EditorView } from "@tiptap/pm/view"

/** Is the closest list around this position a bullet list or a checklist? */
function inPlainList($pos: ResolvedPos): boolean {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const name = $pos.node(depth).type.name
    if (name === "bulletList" || name === "taskList") return true
    if (name === "orderedList") return false
  }
  return false
}

function setAutocapitalize(view: EditorView, $pos: ResolvedPos) {
  const value = inPlainList($pos) ? "none" : "sentences"
  if (view.dom.getAttribute("autocapitalize") !== value) {
    view.dom.setAttribute("autocapitalize", value)
  }
}

/**
 * Stops phone keyboards from capitalizing the first letter of bullet list and checklist items.
 *
 * Keyboards only look at the focused element, which is the whole editor, so the attribute has no
 * effect on the list itself. It's set on the editor instead and follows the cursor.
 */
export const ListAutocapitalize = Extension.create({
  name: "listAutocapitalize",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        view(view) {
          setAutocapitalize(view, view.state.selection.$from)
          return {
            update(v, prev) {
              // Other updates, such as someone else's cursor moving, must not undo what
              // mousedown set below.
              if (v.state.selection.eq(prev.selection) && v.state.doc.eq(prev.doc)) return
              setAutocapitalize(v, v.state.selection.$from)
            },
          }
        },
        props: {
          handleDOMEvents: {
            // A tap focuses the editor before the cursor moves, and iOS may read the attribute
            // only on focus. So set it for the tapped position first.
            mousedown(view, event) {
              const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
              if (hit) setAutocapitalize(view, view.state.doc.resolve(hit.pos))
              return false
            },
          },
        },
      }),
    ]
  },
})
