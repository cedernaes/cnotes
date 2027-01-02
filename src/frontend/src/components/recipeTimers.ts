import { timerLabel } from "@cnotes/shared"
import { mergeAttributes, Node, type Editor } from "@tiptap/core"
import type { Node as DocNode, ResolvedPos } from "@tiptap/pm/model"
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { findDurations } from "../lib/durations"
import { newId } from "../lib/ids"
import { createTimerButton } from "./timerButton"

const key = new PluginKey<DecorationSet>("recipeTimers")

/** "Step 2" for a position in a recipe's second step. Empty elsewhere. */
function stepName($pos: ResolvedPos): string {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth)
    if (node.type.name === "taskList" && node.attrs.kind === "steps") {
      return `Step ${$pos.index(depth) + 1}`
    }
  }
  return ""
}

/** Buttons after the times mentioned in a recipe's steps. They're drawn on top, not saved. */
function mentionedTimes(doc: DocNode, pageId: string): DecorationSet {
  const found: Decoration[] = []
  // Tells apart the times in several lists, each with a step 1.
  let count = 0
  doc.descendants((line, pos) => {
    if (!line.isTextblock) return true
    const name = stepName(doc.resolve(pos))
    let hasTimer = false
    line.forEach((child) => {
      if (child.type.name === "timer") hasTimer = true
    })
    // A timer you added yourself is for the time in the text, so one button is enough.
    if (!name || hasTimer) return false
    // Leaves, such as line breaks, take up one position each.
    const text = line.textBetween(0, line.content.size, undefined, "\n")
    for (const { ms, end } of findDurations(text)) {
      const source = `${pageId}:time-${count++}:${ms}`
      let button: ReturnType<typeof createTimerButton> | null = null
      found.push(
        Decoration.widget(
          pos + 1 + end,
          () => {
            button = createTimerButton({ source, pageId, ms, label: "", name: () => name })
            return button.dom
          },
          {
            side: 1,
            key: `${source} ${name}`,
            stopEvent: () => true,
            ignoreSelection: true,
            destroy: () => button?.destroy(),
          },
        ),
      )
    }
    return false
  })
  return DecorationSet.create(doc, found)
}

/**
 * A timer in the text of a recipe. Writing the recipe puts it there; following the recipe starts
 * it. What's saved is only its name and length: the time left is kept by lib/timers.ts.
 */
export const RecipeTimer = Node.create<{ pageId: string }>({
  name: "timer",
  group: "inline",
  inline: true,
  atom: true,
  addOptions: () => ({ pageId: "" }),
  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-id") ?? "",
        renderHTML: ({ id }) => ({ "data-id": id as string }),
      },
      name: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-name") ?? "",
        renderHTML: ({ name }) => ({ "data-name": name as string }),
      },
      ms: {
        default: 0,
        parseHTML: (element) => Number(element.getAttribute("data-timer")) || 0,
        renderHTML: ({ ms }) => ({ "data-timer": String(ms) }),
      },
    }
  },
  parseHTML: () => [{ tag: "span[data-timer]" }],
  renderHTML: ({ node, HTMLAttributes }) => [
    "span",
    mergeAttributes(HTMLAttributes),
    timerLabel(node.attrs.name as string, node.attrs.ms as number),
  ],
  renderText: ({ node }) => timerLabel(node.attrs.name as string, node.attrs.ms as number),
  addNodeView() {
    const { pageId } = this.options
    return ({ node, editor, getPos }) => {
      const { id, name, ms } = node.attrs as { id: string; name: string; ms: number }
      const button = createTimerButton({
        source: `${pageId}:${id || `${name}:${ms}`}`,
        pageId,
        ms,
        label: name,
        name: () => {
          const pos = getPos()
          return name || (pos === undefined ? "" : stepName(editor.state.doc.resolve(pos)))
        },
      })
      return { ...button, stopEvent: () => true, ignoreMutation: () => true }
    }
  },
  addProseMirrorPlugins() {
    const { pageId } = this.options
    return [
      new Plugin({
        key,
        state: {
          init: (_, { doc }) => mentionedTimes(doc, pageId),
          apply: (tr, current) => (tr.docChanged ? mentionedTimes(tr.doc, pageId) : current),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ]
  },
})

/** Where a new timer goes: at the cursor, or after the last step if the cursor is in a heading. */
function timerPosition(doc: DocNode, $cursor: ResolvedPos): number {
  let pos = $cursor.pos
  if ($cursor.parent.type.name === "paragraph") return pos
  doc.descendants((node, nodePos) => {
    if (node.type.name === "paragraph" && stepName(doc.resolve(nodePos))) {
      pos = nodePos + 1 + node.content.size
    }
  })
  return pos
}

/** Adds a timer to the text, without starting it. */
export function insertTimer(editor: Editor, name: string, ms: number) {
  const { doc, schema, selection, tr } = editor.state
  const pos = timerPosition(doc, selection.$to)
  const $pos = doc.resolve(pos)
  const before = $pos.parent.textBetween(0, $pos.parentOffset, undefined, "\n")
  const after = $pos.parent.textBetween($pos.parentOffset, $pos.parent.content.size)
  const timer = schema.nodes.timer!.create({ id: newId(), name, ms })
  const content = [
    ...(before && !/\s$/.test(before) ? [schema.text(" ")] : []),
    timer,
    ...(/^\s/.test(after) ? [] : [schema.text(" ")]),
  ]
  tr.insert(pos, content)
  // Go on writing after it.
  const end = pos + content.reduce((size, node) => size + node.nodeSize, 0)
  tr.setSelection(TextSelection.create(tr.doc, end))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}
