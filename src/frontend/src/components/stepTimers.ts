import { Extension } from "@tiptap/core"
import type { Node } from "@tiptap/pm/model"
import { Plugin, PluginKey } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"
import { durationLabel, findDurations } from "../lib/durations"
import { startTimer } from "../lib/timers"

const key = new PluginKey<DecorationSet>("stepTimers")

function timerButton(ms: number, name: string, pageId: string): HTMLElement {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "step-timer"
  button.contentEditable = "false"
  button.textContent = `▷ ${durationLabel(ms)}`
  button.setAttribute("aria-label", `Start timer: ${name}, ${durationLabel(ms)}`)
  // Keeps the on-screen keyboard closed.
  button.addEventListener("mousedown", (event) => event.preventDefault())
  button.addEventListener("click", () => startTimer({ name, pageId, ms }))
  return button
}

function buttons(doc: Node, pageId: string): DecorationSet {
  const found: Decoration[] = []
  doc.descendants((list, listPos) => {
    if (list.type.name !== "taskList" || list.attrs.kind !== "steps") return true
    list.forEach((step, stepPos, index) => {
      const name = `Step ${index + 1}`
      step.descendants((line, linePos) => {
        if (!line.isTextblock) return true
        // Leaves, such as line breaks, take up one position each.
        const text = line.textBetween(0, line.content.size, undefined, "\n")
        for (const { ms, end } of findDurations(text)) {
          const pos = listPos + 1 + stepPos + 1 + linePos + 1 + end
          found.push(
            Decoration.widget(pos, () => timerButton(ms, name, pageId), {
              side: 1,
              key: `${name} ${ms}`,
              stopEvent: () => true,
              ignoreSelection: true,
            }),
          )
        }
        return false
      })
    })
    return false
  })
  return DecorationSet.create(doc, found)
}

/** A button after every time mentioned in a recipe's steps. It's drawn on top, not saved. */
export const StepTimers = Extension.create<{ pageId: string }>({
  name: "stepTimers",
  addOptions: () => ({ pageId: "" }),
  addProseMirrorPlugins() {
    const { pageId } = this.options
    return [
      new Plugin({
        key,
        state: {
          init: (_, { doc }) => buttons(doc, pageId),
          apply: (tr, current) => (tr.docChanged ? buttons(tr.doc, pageId) : current),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ]
  },
})
