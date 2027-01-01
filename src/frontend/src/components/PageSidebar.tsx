import { buildTree, pagePath } from "@cnotes/shared"
import { useParams } from "@tanstack/react-router"
import { useEffect, useMemo, useRef } from "react"
import { setCollapsed } from "../lib/collapsed"
import { useCreatePage } from "../lib/useCreatePage"
import { usePages } from "../lib/workspace"
import { PageTree } from "./PageTree"
import { Button } from "./ui"

/** Page overview: the whole hierarchy, with the open page highlighted. */
export function PageSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pages = usePages()
  const createPage = useCreatePage()
  const { pageId } = useParams({ strict: false })
  const tree = useMemo(() => buildTree(pages), [pages])
  const ref = useRef<HTMLElement>(null)

  // Unfold the levels above the open page, so that it's always in view.
  const ancestors = pageId
    ? pagePath(pages, pageId)
        .slice(0, -1)
        .map((p) => p.id)
        .join(" ")
    : ""
  useEffect(() => {
    if (ancestors) setCollapsed(ancestors.split(" "), false)
    const frame = requestAnimationFrame(() =>
      ref.current?.querySelector("[data-current]")?.scrollIntoView({ block: "nearest" }),
    )
    return () => cancelAnimationFrame(frame)
  }, [pageId, ancestors])

  return (
    <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      <nav ref={ref} aria-label="Page overview" className="flex-1 overflow-y-auto p-2 text-sm">
        <h2 className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
          Pages
        </h2>
        {tree.length ? (
          <PageTree nodes={tree} currentId={pageId} onNavigate={onNavigate} />
        ) : (
          <p className="px-2 text-stone-500">No pages yet.</p>
        )}
      </nav>
      <div className="border-t border-stone-200 p-2 dark:border-stone-800">
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => {
            createPage()
            onNavigate?.()
          }}
        >
          + New page
        </Button>
      </div>
    </div>
  )
}

/** The page overview on small screens: slides over the page from the left. */
export function PageDrawer({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label="Page overview"
      onCancel={onClose}
      onClick={(e) => {
        // The dialog's content covers it, so a click on the element itself is on the backdrop.
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-0 h-dvh max-h-none w-80 max-w-[85vw] bg-stone-100 text-inherit backdrop:bg-black/40 dark:bg-stone-950"
    >
      <PageSidebar onNavigate={onClose} />
    </dialog>
  )
}
