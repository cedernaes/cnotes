import { buildTree, pagePath } from "@cnotes/shared"
import { Link, useParams } from "@tanstack/react-router"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { setCollapsed } from "../lib/collapsed"
import { useCreatePage } from "../lib/useCreatePage"
import { usePages } from "../lib/workspace"
import { PageTree } from "./PageTree"
import { SearchResults } from "./SearchResults"
import { Button } from "./ui"

/**
 * Search, the page hierarchy with the open page highlighted, archive and settings.
 * In the drawer, `onClose` adds a close button and is called when you go somewhere.
 */
export function PageSidebar({ onClose }: { onClose?: () => void }) {
  const pages = usePages()
  const createPage = useCreatePage()
  const { pageId } = useParams({ strict: false })
  const [query, setQuery] = useState("")
  const searching = query.trim() !== ""
  const tree = useMemo(() => buildTree(pages), [pages])
  const archivedCount = pages.filter((p) => p.archived).length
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
    <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-sm max-sm:pr-[env(safe-area-inset-right)]">
      <div className="flex gap-1 p-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search all pages"
          aria-label="Search"
          className="block min-h-11 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 text-base lg:min-h-9 lg:text-sm dark:border-stone-600 dark:bg-stone-800"
        />
        {onClose && (
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>
      {searching ? (
        <div className="flex-1 overflow-y-auto px-2 pb-2">
          <SearchResults
            query={query}
            onNavigate={() => {
              setQuery("")
              onClose?.()
            }}
          />
        </div>
      ) : (
        <nav ref={ref} aria-label="Page overview" className="flex-1 overflow-y-auto px-2 pb-2">
          <SidebarLink to="/" label="Home" icon={HOME_ICON} onClick={onClose} />
          <h2 className="px-2 pt-4 pb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
            Pages
          </h2>
          {tree.length ? (
            <PageTree nodes={tree} currentId={pageId} onNavigate={onClose} />
          ) : (
            <p className="px-2 text-stone-500">No pages yet.</p>
          )}
        </nav>
      )}
      <div className="border-t border-stone-200 p-2 dark:border-stone-800">
        <Button
          variant="ghost"
          className="w-full"
          onClick={() => {
            createPage()
            onClose?.()
          }}
        >
          + New page
        </Button>
        <div className="flex justify-between text-stone-500">
          <SidebarLink to="/settings" label="Settings" icon={SETTINGS_ICON} onClick={onClose} />
          {archivedCount > 0 && (
            <SidebarLink to="/archived" label={`Archived (${archivedCount})`} onClick={onClose} />
          )}
        </div>
      </div>
    </div>
  )
}

function SidebarLink({
  to,
  label,
  icon,
  onClick,
}: {
  to: "/" | "/archived" | "/settings"
  label: string
  icon?: string
  onClick?: () => void
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      activeOptions={{ exact: true }}
      activeProps={{ className: "bg-amber-100 font-semibold dark:bg-amber-900/60" }}
      inactiveProps={{ className: "hover:bg-stone-200/70 dark:hover:bg-stone-800" }}
      className="flex min-h-11 items-center gap-2 rounded-lg px-2 lg:min-h-9"
    >
      {icon && (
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
          <path d={icon} />
        </svg>
      )}
      {label}
    </Link>
  )
}

const HOME_ICON = "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"
const SETTINGS_ICON =
  "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"

/** The side panel on small screens: covers a phone, and the left of a tablet. */
export function PageDrawer({
  focusSearch,
  onClose,
}: {
  focusSearch: boolean
  onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // A layout effect cleans up while the dialog is still in the page, so that closing it moves
  // focus out of the search field and the bottom bar notices.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    // The browser focuses the search field, which would open the on-screen keyboard.
    if (focusSearch) dialog.querySelector("input")?.focus()
    else dialog.focus()
    return () => dialog.close()
  }, [focusSearch])
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label="Page overview"
      onCancel={onClose}
      onClick={(e) => {
        // The dialog's content covers it, so a click on the element itself is on the backdrop.
        if (e.target === e.currentTarget) onClose()
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none sm:w-80 bg-stone-100 text-inherit outline-none backdrop:bg-black/40 dark:bg-stone-950"
    >
      <PageSidebar onClose={onClose} />
    </dialog>
  )
}
