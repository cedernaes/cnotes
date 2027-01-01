import type { TreeNode } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import { setCollapsed, useCollapsed } from "../lib/collapsed"
import { useCreatePage } from "../lib/useCreatePage"
import { OpenTasks, pageTitle } from "./PageLink"

/** The page hierarchy with foldable levels. Highlights `currentId`. */
export function PageTree({
  nodes,
  currentId,
  onNavigate,
}: {
  nodes: TreeNode[]
  currentId?: string
  onNavigate?: () => void
}) {
  const collapsed = useCollapsed()
  const createPage = useCreatePage()
  return (
    <ul>
      {nodes.map(({ page, children }) => {
        const title = pageTitle(page)
        const current = page.id === currentId
        const open = !collapsed.has(page.id)
        return (
          <li key={page.id}>
            <div
              data-current={current || undefined}
              className={`group flex items-center rounded-lg ${
                current
                  ? "bg-amber-100 font-semibold dark:bg-amber-900/60"
                  : "hover:bg-stone-200/70 dark:hover:bg-stone-800"
              }`}
            >
              {children.length > 0 ? (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={`Subpages of ${title}`}
                  onClick={() => setCollapsed([page.id], open)}
                  className="flex h-11 w-8 shrink-0 items-center justify-center text-stone-500 lg:h-9"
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
                onClick={onNavigate}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 lg:min-h-9"
              >
                <span aria-hidden className="flex w-5 shrink-0 justify-center">
                  {page.emoji || (
                    <svg viewBox="0 0 24 24" className="h-4 w-4 text-stone-400" {...stroke}>
                      <path d="M6 3h9l4 4v14H6zM14 3v5h5" />
                    </svg>
                  )}
                </span>
                <span className={`truncate ${page.title.trim() ? "" : "text-stone-400"}`}>
                  {title}
                </span>
                <OpenTasks count={page.openTasks} />
              </Link>
              <button
                type="button"
                aria-label={`Add subpage to ${title}`}
                title="Add subpage"
                onClick={() => {
                  setCollapsed([page.id], false)
                  createPage(page.id)
                  onNavigate?.()
                }}
                className="flex h-11 w-9 shrink-0 items-center justify-center text-stone-400 hover:text-stone-900 focus-visible:opacity-100 lg:h-9 lg:opacity-0 lg:group-hover:opacity-100 dark:hover:text-white"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" {...stroke}>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
            {children.length > 0 && open && (
              <div className="ml-4 border-l border-stone-300 pl-1 dark:border-stone-700">
                <PageTree nodes={children} currentId={currentId} onNavigate={onNavigate} />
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
