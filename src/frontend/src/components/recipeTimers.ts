import { timerLabel } from "@cnotes/shared"
import { mergeAttributes, Node, type Editor } from "@tiptap/core"
import type { Node as DocNode, ResolvedPos } from "@tiptap/pm/model"
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { findDurations } from "../lib/durations"
import { newId } from "../lib/ids"
import { changeTimer } from "../lib/timers"
import { createTimerButton } from "./timerButton"

export interface TimerAttrs {
  id: string
  name: string
  ms: number
}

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
      const { id, name, ms } = node.attrs as TimerAttrs
      const button = createTimerButton({
        source: id || `${pageId}:${name}:${ms}`,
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
        props: {
          decorations: (state) => {
            const times = key.getState(state)
            const active = timerAtCursor(state)
            if (!active || !times) return times
            const { pos } = active
            return times.add(state.doc, [
              Decoration.node(pos, pos + 1, { class: "recipe-timer-active" }),
            ])
          },
        },
      }),
    ]
  },
})

/**
 * The timer the cursor is at: selected, or right beside the cursor. At the end of a line there may
 * be spaces between them, since that's where the cursor ends up when you tap after the line.
 */
function timerAtCursor({ selection }: EditorState): { node: DocNode; pos: number } | null {
  const isTimer = (node: DocNode | null | undefined) => node?.type.name === "timer"
  if (selection instanceof NodeSelection) {
    return isTimer(selection.node) ? { node: selection.node, pos: selection.from } : null
  }
  const { $from, empty } = selection
  if (!empty || !$from.parent.isTextblock) return null
  const { nodeBefore, nodeAfter } = $from
  if (isTimer(nodeBefore)) return { node: nodeBefore!, pos: $from.pos - 1 }
  if (isTimer(nodeAfter)) return { node: nodeAfter!, pos: $from.pos }
  if (nodeAfter || !nodeBefore?.isText || nodeBefore.text?.trim()) return null
  const pos = $from.pos - nodeBefore.nodeSize
  const timer = $from.doc.resolve(pos).nodeBefore
  return isTimer(timer) ? { node: timer!, pos: pos - 1 } : null
}

/** The timer that the toolbar button would edit. */
export function activeTimer(editor: Editor): TimerAttrs | null {
  const { id, name, ms } = (timerAtCursor(editor.state)?.node.attrs ?? {}) as Partial<TimerAttrs>
  return ms === undefined ? null : { id: id ?? "", name: name ?? "", ms }
}

/** Gives a timer in the text another name and length, also if it's already running. */
export function editTimer(editor: Editor, old: TimerAttrs, name: string, ms: number) {
  const { tr } = editor.state
  // Someone else may have moved it in the meantime, so look for it.
  let pos: number | null = null
  tr.doc.descendants((node, nodePos) => {
    const { attrs } = node
    if (node.type.name !== "timer" || attrs.id !== old.id) return
    if (old.id || (attrs.name === old.name && attrs.ms === old.ms)) pos = nodePos
  })
  if (pos !== null) {
    const id = old.id || newId()
    tr.setNodeMarkup(pos, null, { id, name, ms })
    tr.setSelection(TextSelection.create(tr.doc, pos + 1))
    editor.view.dispatch(tr)
    changeTimer(id, { name, ms })
  }
  editor.view.focus()
}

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
