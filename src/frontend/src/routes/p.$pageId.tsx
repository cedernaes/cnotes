import {
  attachmentIds,
  compareSiblings,
  CONTENT_FIELD,
  contentToText,
  countTasks,
  isPageId,
  isSelfOrDescendant,
  isStartContent,
  pageDocName,
  pagePath,
  recipeProgress,
  setStartContent,
  type PageMeta,
  type PageType,
} from "@cnotes/shared"
import { createFileRoute, Link, useBlocker, useNavigate } from "@tanstack/react-router"
import type { Editor as TiptapEditor } from "@tiptap/core"
import { Pin } from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Breadcrumb } from "../components/Breadcrumb"
import { Editor } from "../components/Editor"
import { IconPicker } from "../components/IconPicker"
import { pageTitle } from "../components/PageLink"
import { PageTypePicker } from "../components/PageTypePicker"
import { Button, formatRelative } from "../components/ui"
import { UnsavedPageDialog } from "../components/UnsavedPageDialog"
import { useUser } from "../lib/auth"
import { useDraft } from "../lib/draft"
import { useMarkOpened } from "../lib/opened"
import { sync } from "../lib/sync"
import { timeLeft } from "../lib/timeLeft"
import { useDismiss } from "../lib/useDismiss"
import { useDoc, useProviderSynced } from "../lib/useDoc"
import { useCreatePage } from "../lib/useCreatePage"
import { useUsers } from "../lib/users"
import {
  createPage as savePage,
  movePage,
  setPinned,
  setRecipeProgress,
  updatePage,
  usePages,
  usePinned,
  useWorkspaceReady,
} from "../lib/workspace"

export const Route = createFileRoute("/p/$pageId")({
  validateSearch: (search: Record<string, unknown>): { new?: boolean; parent?: string } =>
    search.new === true || search.new === "true"
      ? {
          new: true,
          ...(typeof search.parent === "string" && isPageId(search.parent)
            ? { parent: search.parent }
            : {}),
        }
      : {},
  component: PageScreen,
})

function PageScreen() {
  const { pageId } = Route.useParams()
  const { new: isNew } = Route.useSearch()
  const pages = usePages()
  const ready = useWorkspaceReady()
  const draft = useDraft(pages)
  const page = pages.find((p) => p.id === pageId) ?? draft

  if (!page) {
    return ready ? (
      <div className="space-y-3">
        <p>This page doesn’t exist, or hasn’t reached this device yet.</p>
        <Link to="/" className="underline">
          Home
        </Link>
      </div>
    ) : null
  }
  return <PageView key={pageId} page={page} pages={pages} isNew={!!isNew} draft={page === draft} />
}

/** TipTap keeps the editor on its element. */
type EditorElement = HTMLElement & { editor?: TiptapEditor }

function firstEmptyLine(editor: TiptapEditor): number | null {
  let found: number | null = null
  editor.state.doc.descendants((node, pos) => {
    if (found === null && node.isTextblock && !node.content.size) found = pos + 1
    return found === null
  })
  return found
}

function PageView({
  page: savedPage,
  pages,
  isNew,
  draft,
}: {
  page: PageMeta
  pages: PageMeta[]
  isNew: boolean
  /** A new page without a name yet. It isn't in the workspace and never leaves this screen. */
  draft: boolean
}) {
  const user = useUser()
  const [draftIcon, setDraftIcon] = useState("")
  const [draftType, setDraftType] = useState<PageType>("text")
  const page = draft ? { ...savedPage, icon: draftIcon, type: draftType } : savedPage
  /** You made the page just now, so all its content is on this device. */
  const [justMade] = useState(draft)
  const users = useUsers()
  useMarkOpened(user.id, page)
  const handle = useDoc(pageDocName(page.id), draft)
  const synced = useProviderSynced(handle)
  // The page type is chosen while making the page: until it has a name and something is written.
  // After that it's in the page menu, where it isn't changed by accident.
  const [written, setWritten] = useState(false)
  const choosingType = draft || (justMade && !written)
  useEffect(() => {
    if (!justMade || !handle) return
    const { doc } = handle
    const check = () => {
      if (!isStartContent(doc)) setWritten(true)
    }
    doc.on("update", check)
    return () => doc.off("update", check)
  }, [justMade, handle])
  const pinned = usePinned().includes(page.id)
  const createPage = useCreatePage()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [moving, setMoving] = useState(false)
  const [notDownloaded, setNotDownloaded] = useState(false)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  useDismiss(
    menuOpen,
    useCallback(() => setMenuOpen(false), []),
    menuRef,
    menuButtonRef,
  )

  const path = useMemo(
    () =>
      draft
        ? page.parentId
          ? pagePath(pages, page.parentId)
          : []
        : pagePath(pages, page.id).slice(0, -1),
    [pages, page.id, page.parentId, draft],
  )
  const subpages = useMemo(
    () => pages.filter((p) => p.parentId === page.id && !p.archived).sort(compareSiblings),
    [pages, page.id],
  )
  const editedBy = users.find((u) => u.id === page.updatedBy)?.displayName

  useEffect(() => {
    if (isNew) titleRef.current?.focus()
  }, [isNew])

  // Grow the title field with its content.
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [page.title])

  // Offline and never opened on this device: explain the empty page.
  useEffect(() => {
    if (!handle) return
    let alive = true
    void handle.localReady.then(() => {
      if (!alive) return
      const empty = handle.doc.getXmlFragment(CONTENT_FIELD).length === 0
      setNotDownloaded(!draft && empty && !handle.provider.isSynced && !navigator.onLine)
    })
    return () => {
      alive = false
    }
  }, [handle, synced, draft])

  /** Adds a draft to the workspace, for everyone to see. */
  function saveDraft(title: string) {
    savePage(page.id, user.id, {
      type: page.type,
      title,
      icon: page.icon,
      parentId: page.parentId,
      openTasks: handle ? countTasks(handle.doc.getXmlFragment(CONTENT_FIELD)).open : 0,
    })
    if (handle && page.type === "recipe") {
      setRecipeProgress(page.id, recipeProgress(handle.doc.getXmlFragment(CONTENT_FIELD)))
    }
    sync.publish(pageDocName(page.id))
  }

  function onTitleChange(title: string) {
    if (!draft) return updatePage(page.id, user.id, { title })
    if (!title.trim()) return
    saveDraft(title)
    // The address no longer has to say that this is a new page, and where it goes.
    void navigate({
      to: "/p/$pageId",
      params: { pageId: page.id },
      search: {},
      replace: true,
      resetScroll: false,
    })
  }

  function onTypeChange(type: PageType) {
    // A page whose content may still be on its way from the server isn't known to be empty.
    if (handle && (justMade || synced) && isStartContent(handle.doc)) {
      setStartContent(handle.doc, type)
    }
    if (draft) setDraftType(type)
    else updatePage(page.id, user.id, { type })
  }

  const hasUnsavedContent = () => {
    if (!draft || !handle) return false
    const content = handle.doc.getXmlFragment(CONTENT_FIELD)
    return (
      !isStartContent(handle.doc) && (!!contentToText(content) || attachmentIds(content).length > 0)
    )
  }
  const leaving = useBlocker({
    shouldBlockFn: ({ current, next }) => current.pathname !== next.pathname && hasUnsavedContent(),
    enableBeforeUnload: hasUnsavedContent,
    withResolver: true,
  })

  return (
    <article className="space-y-2">
      {leaving.status === "blocked" && (
        <UnsavedPageDialog
          onSave={(title) => {
            saveDraft(title)
            leaving.proceed()
          }}
          onDiscard={leaving.proceed}
          onStay={leaving.reset}
        />
      )}
      <Breadcrumb path={path} page={page} subpages={subpages} />
      <div className="flex items-start gap-2">
        <IconPicker
          page={page}
          onChange={(patch) =>
            draft ? setDraftIcon(patch.icon ?? "") : updatePage(page.id, user.id, patch)
          }
        />
        <textarea
          ref={titleRef}
          aria-label="Page title"
          rows={1}
          value={page.title}
          placeholder="Untitled"
          onChange={(e) => onTitleChange(e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              const editor = (document.querySelector(".cnotes-editor") as EditorElement | null)
                ?.editor
              // A new list or recipe is ready to be written from its first empty line.
              if (handle && isStartContent(handle.doc))
                editor?.commands.focus(firstEmptyLine(editor))
              else editor?.commands.focus()
            }
          }}
          className="min-w-0 flex-1 resize-none overflow-hidden bg-transparent pt-1 text-2xl font-semibold outline-none placeholder:text-muted"
        />
        {!draft && (
          <div ref={menuRef} className="relative">
            <Button
              ref={menuButtonRef}
              variant="ghost"
              aria-label="Page actions"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="px-3"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </Button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-xl border py-1 shadow-lg border-line bg-surface"
                onClick={() => setMenuOpen(false)}
              >
                <MenuItem onClick={() => setPinned(page.id, !pinned)}>
                  {pinned ? "Unpin from Home" : "Pin to Home"}
                </MenuItem>
                <MenuItem onClick={() => createPage(page.id)}>Add subpage</MenuItem>
                <MenuItem onClick={() => setMoving(true)}>Move…</MenuItem>
                {!choosingType && (
                  <div className="border-y border-line px-4 py-2">
                    <PageTypePicker type={page.type} onChange={onTypeChange} />
                  </div>
                )}
                {page.archived ? (
                  <MenuItem onClick={() => updatePage(page.id, user.id, { archived: false })}>
                    Restore
                  </MenuItem>
                ) : (
                  <MenuItem
                    onClick={() => {
                      updatePage(page.id, user.id, { archived: true })
                      setPinned(page.id, false)
                      void navigate({ to: "/" })
                    }}
                  >
                    Delete
                  </MenuItem>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <p className="text-xs text-muted">
        {page.archived && (
          <span className="mr-2 rounded px-1.5 py-0.5 bg-selected">Deleted · {timeLeft(page)}</span>
        )}
        {pinned && (
          <span className="mr-2 inline-flex items-center gap-1">
            <Pin className="h-3 w-3" aria-hidden />
            Pinned
          </span>
        )}
        {draft && "Not saved yet. Give the page a name to save it."}
        {page.updatedAt > 0 && (
          <>
            Edited {formatRelative(page.updatedAt)}
            {editedBy ? ` by ${editedBy}` : ""}
          </>
        )}
      </p>
      {choosingType && <PageTypePicker type={page.type} onChange={onTypeChange} />}
      {moving && <MoveDialog page={page} pages={pages} onClose={() => setMoving(false)} />}
      {notDownloaded && (
        <p className="rounded-lg p-3 text-sm bg-selected text-ink">
          This page hasn’t been downloaded to this device yet. It will appear when you’re back
          online. Tip: pin pages you need offline.
        </p>
      )}
      {handle && (
        <Editor handle={handle} pageId={page.id} type={page.type} user={user} autoFocus={false} />
      )}
    </article>
  )
}

function MenuItem({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className="block min-h-11 w-full px-4 text-left text-sm hover:bg-selected"
    >
      {children}
    </button>
  )
}

function MoveDialog({
  page,
  pages,
  onClose,
}: {
  page: PageMeta
  pages: PageMeta[]
  onClose: () => void
}) {
  const user = useUser()
  const options = pages
    .filter((p) => !p.archived && !isSelfOrDescendant(pages, page.id, p.id))
    .map((p) => ({ id: p.id, label: pagePath(pages, p.id).map(pageTitle).join(" / ") }))
    .sort((a, b) => a.label.localeCompare(b.label))
  const [target, setTarget] = useState(page.parentId ?? "")
  return (
    <div className="space-y-2 rounded-xl border p-3 border-line bg-surface">
      <label className="block text-sm font-medium" htmlFor="move-target">
        Move “{pageTitle(page)}” to
      </label>
      <select
        id="move-target"
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        className="block min-h-11 w-full rounded-lg border px-2 border-line bg-canvas"
      >
        <option value="">Top level</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <Button
          onClick={() => {
            movePage(page.id, target || null, user.id)
            onClose()
          }}
        >
          Move
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
