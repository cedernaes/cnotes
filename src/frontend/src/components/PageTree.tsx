import type { TreeNode } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import { setCollapsed, useCollapsed } from "../lib/collapsed"
import { useCreatePage } from "../lib/useCreatePage"
import { OpenTasks, PageIcon, pageTitle } from "./PageLink"

/** The page hierarchy with foldable levels. Highlights `currentId`. */
export function PageTree({
  nodes,
  currentId,
  draftId,
}: {
  nodes: TreeNode[]
  currentId?: string
  /** A new page that isn't saved yet. It's always the open one, so it's no link. */
  draftId?: string
}) {
  const collapsed = useCollapsed()
  const createPage = useCreatePage()
  return (
    <ul>
      {nodes.map(({ page, children }) => {
        if (page.id === draftId) {
          return (
            <li
              key={page.id}
              data-current
              aria-current="page"
              className="flex min-h-11 items-center gap-2 rounded-lg bg-selected pl-8 text-muted italic lg:min-h-9"
            >
              <span aria-hidden className="flex w-5 shrink-0 justify-center">
                <PageIcon page={page} />
              </span>
              <span className="truncate">Unsaved page</span>
            </li>
          )
        }
        const title = pageTitle(page)
        const current = page.id === currentId
        const open = !collapsed.has(page.id)
        return (
          <li key={page.id}>
            <div
              data-current={current || undefined}
              className={`group flex items-center rounded-lg ${
                current ? "font-semibold bg-selected" : "hover:bg-surface"
              }`}
            >
              {children.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`Subpages of ${title}`}
                  onClick={() => setCollapsed([page.id], open)}
                  className="flex h-11 w-8 shrink-0 items-center justify-center text-muted lg:h-9"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`}
                    {...stroke}
                  >
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              ) : (
                <span className="w-8 shrink-0" />
              )}
              <Link
                to="/p/$pageId"
                params={{ pageId: page.id }}
                aria-current={current ? "page" : undefined}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 lg:min-h-9"
              >
                <span aria-hidden className="flex w-5 shrink-0 justify-center">
                  <PageIcon page={page} />
                </span>
                <span className={`truncate ${page.title.trim() ? "" : "text-muted"}`}>{title}</span>
                <OpenTasks count={page.openTasks} />
              </Link>
              <button
                type="button"
                aria-label={`Add subpage to ${title}`}
                title="Add subpage"
                onClick={() => {
                  setCollapsed([page.id], false)
                  createPage(page.id)
                }}
                className="flex h-11 w-9 shrink-0 items-center justify-center text-muted focus-visible:opacity-100 lg:h-9 lg:opacity-0 lg:group-hover:opacity-100 hover:text-ink"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" {...stroke}>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
            {children.length > 0 && open && (
              <div className="ml-4 border-l pl-1 border-line">
                <PageTree nodes={children} currentId={currentId} draftId={draftId} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const
