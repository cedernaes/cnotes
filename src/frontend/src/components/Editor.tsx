import {
  CONTENT_FIELD,
  countTasks,
  FILE_URL_PREFIX,
  recipeProgress,
  type Attachment,
  type PageType,
} from "@cnotes/shared"
import type { Editor as TiptapEditor } from "@tiptap/core"
import { EditorContent, useEditor, useEditorState } from "@tiptap/react"
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react"
import { ApiError } from "../lib/api"
import { userColor } from "../lib/ids"
import type { DocHandle } from "../lib/sync"
import { useDismiss } from "../lib/useDismiss"
import { canKeepScreenOn, useKeepScreenOn } from "../lib/useWakeLock"
import { setRecipeProgress, touchPage, updatePage } from "../lib/workspace"
import { editorExtensions, looksLikeMarkdown } from "./editorExtensions"
import { activeHeading, HeadingButton, HeadingMenu } from "./HeadingMenu"
import { activeRecipeList, toggleRecipeList } from "./recipeLists"
import { activeTimer, editTimer, insertTimer, type TimerAttrs } from "./recipeTimers"
import { TimerForm } from "./TimerForm"
import { ErrorText } from "./ui"

interface Props {
  handle: DocHandle
  pageId: string
  type: PageType
  user: { id: string; displayName: string }
  autoFocus?: boolean
}

/** Removes every checked checklist item (and lists left empty). */
export function clearCheckedItems(editor: TiptapEditor): number {
  const ranges: { from: number; to: number }[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "taskItem" && node.attrs.checked) {
      ranges.push({ from: pos, to: pos + node.nodeSize })
      return false
    }
    return true
  })
  if (!ranges.length) return 0
  const tr = editor.state.tr
  for (const r of ranges.reverse()) {
    const $from = tr.doc.resolve(r.from)
    const list = $from.parent
    // Removing the only item would leave an invalid empty list: remove the list.
    if (list.type.name === "taskList" && list.childCount === 1) {
      tr.delete($from.before(), $from.after())
    } else {
      tr.delete(r.from, r.to)
    }
  }
  editor.view.dispatch(tr)
  return ranges.length
}

/** Unticks every checklist item, and removes nothing. */
export function uncheckAll(editor: TiptapEditor) {
  const { tr } = editor.state
  tr.doc.descendants((node, pos) => {
    if (node.type.name === "taskItem" && node.attrs.checked) {
      tr.setNodeAttribute(pos, "checked", false)
    }
  })
  if (tr.docChanged) editor.view.dispatch(tr)
}

async function upload(pageId: string, file: File): Promise<Attachment> {
  const body = new FormData()
  body.append("file", file)
  const res = await fetch(`/api/files?pageId=${encodeURIComponent(pageId)}`, {
    method: "POST",
    body,
  })
  const json = (await res.json().catch(() => ({}))) as Attachment & { error?: string }
  if (!res.ok) throw new ApiError(json.error ?? "Upload failed", res.status)
  return json
}

export function Editor({ handle, pageId, type, user, autoFocus }: Props) {
  const [error, setError] = useState("")
  const [uploading, setUploading] = useState(0)
  const photoInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const editor = useEditor(
    {
      extensions: editorExtensions(handle, pageId, {
        name: user.displayName,
        color: userColor(user.id),
      }),
      autofocus: autoFocus ? "end" : false,
      editorProps: {
        attributes: { class: "cnotes-editor", "data-testid": "editor", spellcheck: "true" },
        handlePaste(view, event) {
          const data = event.clipboardData
          if (!data) return false
          const files = [...data.files]
          if (files.length) {
            void insertFiles(files)
            return true
          }
          const text = data.getData("text/plain")
          if (
            !data.getData("text/html") &&
            text &&
            looksLikeMarkdown(text) &&
            editorRef.current?.markdown
          ) {
            const json = editorRef.current.markdown.parse(text)
            editorRef.current
              .chain()
              .focus()
              .insertContent(json.content ?? [])
              .run()
            return true
          }
          void view
          return false
        },
      },
    },
    [handle, pageId],
  )
  const editorRef = useRef<TiptapEditor | null>(null)
  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      taskList: e?.isActive("taskList") ?? false,
      bulletList: e?.isActive("bulletList") ?? false,
      orderedList: e?.isActive("orderedList") ?? false,
      heading: e ? activeHeading(e) : null,
      bold: e?.isActive("bold") ?? false,
      recipeList: e ? activeRecipeList(e) : null,
      timer: e ? activeTimer(e) : null,
    }),
  })

  // Where the heading menu opens, or null while it is closed.
  const [headingMenuLeft, setHeadingMenuLeft] = useState<number | null>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const headingButton = useRef<HTMLButtonElement>(null)
  const closeHeadingMenu = useCallback(() => setHeadingMenuLeft(null), [setHeadingMenuLeft])
  useDismiss(headingMenuLeft !== null, closeHeadingMenu, toolbar, headingButton)

  // What the timer form is for: a new timer, or the one at the cursor when it opened.
  const [timerForm, setTimerForm] = useState<{ timer: TimerAttrs | null } | null>(null)
  const timerButton = useRef<HTMLButtonElement>(null)
  const closeTimerForm = useCallback(() => setTimerForm(null), [setTimerForm])
  useDismiss(timerForm !== null, closeTimerForm, toolbar, timerButton)
  const [screenOn, setScreenOn] = useKeepScreenOn()

  // Keep the open-task count (shown in page lists) and "last edited" in the workspace.
  const [doneCount, setDoneCount] = useState(0)
  useEffect(() => {
    const fragment = handle.doc.getXmlFragment(CONTENT_FIELD)
    let timer: ReturnType<typeof setTimeout> | null = null
    let lastTouch = 0
    let alive = true
    const recount = () => {
      // A page that isn't on this device yet only looks empty.
      if (!fragment.length && !handle.provider.isSynced) return
      const { open, done } = countTasks(fragment)
      setDoneCount(done)
      updatePage(pageId, user.id, { openTasks: open })
      if (type === "recipe") setRecipeProgress(pageId, recipeProgress(fragment))
    }
    const onUpdate = (_u: Uint8Array, origin: unknown) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(recount, 400)
      const local = origin !== handle.provider && origin !== handle.persistence
      if (local && Date.now() - lastTouch > 60_000) {
        lastTouch = Date.now()
        touchPage(pageId, user.id)
      }
    }
    void handle.localReady.then(() => alive && recount())
    handle.doc.on("update", onUpdate)
    return () => {
      alive = false
      // Don't lose a pending count when leaving the page right after typing.
      if (timer) {
        clearTimeout(timer)
        recount()
      }
      handle.doc.off("update", onUpdate)
    }
  }, [handle, pageId, type, user.id])

  async function insertFiles(files: File[]) {
    setError("")
    for (const file of files) {
      setUploading((n) => n + 1)
      try {
        const a = await upload(pageId, file)
        const chain = editorRef.current?.chain().focus()
        if (!chain) continue
        if (a.isImage) chain.setImage({ src: `${FILE_URL_PREFIX}${a.id}`, alt: a.filename }).run()
        else
          chain
            .insertContent({
              type: "fileAttachment",
              attrs: { id: a.id, filename: a.filename, size: a.size, mime: a.mime },
            })
            .run()
      } catch (err) {
        setError(
          err instanceof TypeError
            ? "Photos and files need a connection to the server. Try again when you are online."
            : err instanceof Error
              ? err.message
              : "Upload failed",
        )
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  return (
    <div>
      <div
        ref={toolbar}
        className="sticky top-[calc(env(safe-area-inset-top)+2.6rem)] z-10 -mx-4 mb-2 border-b border-line bg-canvas/95 backdrop-blur lg:-mx-8"
      >
        {/* The menu is outside the scrolling row, which would cut it off. */}
        <div
          className="flex gap-1 overflow-x-auto px-3 py-1.5 lg:px-7"
          onScroll={closeHeadingMenu}
          onClickCapture={(e) => {
            if (!headingButton.current?.contains(e.target as Node)) closeHeadingMenu()
          }}
        >
          {type === "recipe" &&
            (["ingredients", "steps"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={state?.recipeList === kind}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editor && toggleRecipeList(editor, kind)}
                className={`h-10 shrink-0 rounded-lg px-2 text-sm ${state?.recipeList === kind ? "bg-selected" : "hover:bg-surface"}`}
              >
                {kind === "ingredients" ? "Ingredients" : "Steps"}
              </button>
            ))}
          {type === "recipe" && (
            <Tool
              ref={timerButton}
              label={state?.timer ? "Edit timer" : "Add timer"}
              active={timerForm !== null}
              editing={!!state?.timer}
              onClick={() =>
                setTimerForm((open) => (open ? null : { timer: state?.timer ?? null }))
              }
            >
              <path d="M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9.5 2h5" />
            </Tool>
          )}
          {type === "recipe" && canKeepScreenOn() && (
            <Tool label="Keep screen on" active={screenOn} onClick={() => setScreenOn((on) => !on)}>
              <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5" />
            </Tool>
          )}
          <Tool
            label="Checklist"
            active={state?.taskList}
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
          >
            <path d="M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M4 19h.01M12 19h8" />
          </Tool>
          <Tool
            label="Bullet list"
            active={state?.bulletList}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <path d="M5 6h.01M5 12h.01M5 18h.01M9 6h11M9 12h11M9 18h11" />
          </Tool>
          <Tool
            label="Numbered list"
            active={state?.orderedList}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          >
            <path d="M10 6h10M10 12h10M10 18h10M4 4.5l1.5-1V9M3.8 15.2c.4-1.5 2.7-1.3 2.7.2 0 1.2-2.7 2.2-2.7 3.6h2.9" />
          </Tool>
          <HeadingButton
            ref={headingButton}
            level={state?.heading ?? null}
            open={headingMenuLeft !== null}
            onClick={() => {
              const left = headingButton.current?.getBoundingClientRect().left ?? 0
              const toolbarLeft = toolbar.current?.getBoundingClientRect().left ?? 0
              setHeadingMenuLeft((open) => (open === null ? left - toolbarLeft : null))
            }}
          />
          <Tool
            label="Bold"
            active={state?.bold}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />
          </Tool>
          <Tool label="Add photo" onClick={() => photoInput.current?.click()}>
            <path d="M4 7h3l2-2h6l2 2h3v12H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />
          </Tool>
          <Tool label="Attach file" onClick={() => fileInput.current?.click()}>
            <path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7" />
          </Tool>
          {doneCount > 0 && type !== "recipe" && (
            <button
              type="button"
              onClick={() => editor && clearCheckedItems(editor)}
              aria-label={`Clear checked (${doneCount})`}
              title="Remove checked items"
              className="ml-auto shrink-0 rounded-lg px-2 text-sm text-muted hover:bg-surface"
            >
              Clear ✓ {doneCount}
            </button>
          )}
          {doneCount > 0 && type === "recipe" && (
            <button
              type="button"
              onClick={() => editor && uncheckAll(editor)}
              title="Untick everything"
              // Stays in view when the row is too wide for the screen.
              className="sticky -right-3 ml-auto shrink-0 rounded-lg bg-canvas pr-5 pl-2 text-sm text-accent hover:bg-surface"
            >
              Start over
            </button>
          )}
        </div>
        {type === "recipe" && timerForm && (
          <TimerForm
            timer={timerForm.timer}
            onSave={(name, ms) => {
              if (editor && timerForm.timer) editTimer(editor, timerForm.timer, name, ms)
              else if (editor) insertTimer(editor, name, ms)
              closeTimerForm()
            }}
          />
        )}
        {editor && headingMenuLeft !== null && (
          <HeadingMenu
            editor={editor}
            level={state?.heading ?? null}
            left={headingMenuLeft}
            onClose={closeHeadingMenu}
          />
        )}
      </div>
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="photo-input"
        onChange={(e) => {
          void insertFiles([...(e.target.files ?? [])])
          e.target.value = ""
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        data-testid="file-input"
        onChange={(e) => {
          void insertFiles([...(e.target.files ?? [])])
          e.target.value = ""
        }}
      />
      {uploading > 0 && <p className="mb-2 text-sm text-muted">Uploading…</p>}
      <ErrorText>{error}</ErrorText>
      <EditorContent editor={editor} />
    </div>
  )
}

function Tool({
  ref,
  label,
  active,
  editing,
  onClick,
  children,
}: {
  ref?: Ref<HTMLButtonElement>
  label: string
  active?: boolean
  /** The button changes what is at the cursor, instead of adding something. */
  editing?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-10 w-9 shrink-0 items-center justify-center rounded-lg ${editing ? "bg-edit text-canvas" : active ? "bg-selected" : "hover:bg-surface"}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
    </button>
  )
}
