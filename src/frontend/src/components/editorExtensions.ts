import { CONTENT_FIELD, FILE_URL_PREFIX } from "@cnotes/shared"
import { mergeAttributes, Node } from "@tiptap/core"
import Collaboration from "@tiptap/extension-collaboration"
import CollaborationCaret from "@tiptap/extension-collaboration-caret"
import Image from "@tiptap/extension-image"
import { Placeholder } from "@tiptap/extensions"
import { Markdown } from "@tiptap/markdown"
import StarterKit from "@tiptap/starter-kit"
import { ChecklistBackspace } from "./checklistBackspace"
import type { DocHandle } from "../lib/sync"
import { formatBytes } from "./ui"
import { RecipeTaskList } from "./recipeLists"
import { RecipeTimer } from "./recipeTimers"
import { TaskItem } from "./taskItem"

export const HEADING_LEVELS = [1, 2, 3, 4] as const
export type HeadingLevel = (typeof HEADING_LEVELS)[number]

/** A downloadable file (PDF manual, receipt…) shown as a chip in the text. */
export const FileAttachment = Node.create({
  name: "fileAttachment",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      id: { default: null },
      filename: { default: "file" },
      size: { default: 0 },
      mime: { default: "application/octet-stream" },
    }
  },
  parseHTML() {
    return [{ tag: "a[data-file-attachment]" }]
  },
  renderHTML({ node, HTMLAttributes }) {
    const { id, filename, size } = node.attrs as { id: string; filename: string; size: number }
    return [
      "a",
      mergeAttributes(HTMLAttributes, {
        "data-file-attachment": "",
        href: `${FILE_URL_PREFIX}${id}`,
        download: filename,
        class: "file-chip",
        contenteditable: "false",
      }),
      `📎 ${filename}${size ? ` · ${formatBytes(size)}` : ""}`,
    ]
  },
})

export function editorExtensions(
  handle: DocHandle,
  pageId: string,
  user: { name: string; color: string },
) {
  return [
    StarterKit.configure({
      // Undo history comes from Yjs (Collaboration), so each person undoes only their own edits.
      undoRedo: false,
      link: { openOnClick: true, autolink: true, defaultProtocol: "https" },
      heading: { levels: [...HEADING_LEVELS] },
    }),
    RecipeTaskList,
    TaskItem.configure({ nested: true }),
    Image.configure({ inline: false, allowBase64: false }),
    FileAttachment,
    RecipeTimer.configure({ pageId }),
    ChecklistBackspace,
    Placeholder.configure({ placeholder: 'Write something, or type "[ ] " for a checklist…' }),
    Markdown,
    Collaboration.configure({ document: handle.doc, field: CONTENT_FIELD }),
    CollaborationCaret.configure({ provider: handle.provider, user }),
  ]
}

/** Heuristic: does pasted plain text look like Markdown worth converting? */
export function looksLikeMarkdown(text: string): boolean {
  return (
    /^(#{1,6}\s|[-*+]\s|\d+\.\s|[-*]\s\[[ xX]\]\s|>\s|```)/m.test(text) ||
    /\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)/.test(text)
  )
}
