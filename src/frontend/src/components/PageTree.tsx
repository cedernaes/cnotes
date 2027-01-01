import type { TreeNode } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import { useRef } from "react"
import { createPortal } from "react-dom"
import { useUser } from "../lib/auth"
import { setCollapsed, useCollapsed } from "../lib/collapsed"
import { useCreatePage } from "../lib/useCreatePage"
import { usePageDrag, type PageDrag } from "../lib/usePageDrag"
import { movePage } from "../lib/workspace"
import { OpenTasks, PageIcon, pageTitle } from "./PageLink"

interface LevelProps {
  nodes: TreeNode[]
  currentId?: string
  /** A new page that isn't saved yet. It's always the open one, so it's no link. */
  draftId?: string
}

/** The page hierarchy with foldable levels. Highlights `currentId`. Pages can be dragged around. */
export function PageTree(props: LevelProps) {
  const user = useUser()
  const root = useRef<HTMLDivElement>(null)
  const { drag, handlers } = usePageDrag(root, (id, { parentId, beforeId }) => {
    movePage(id, parentId, user.id, beforeId)
    // Unfold where it went, so that it doesn't seem to disappear.
    if (parentId) setCollapsed([parentId], false)
  })
  const line = drag?.drop?.line
  return (
    <div ref={root} className="relative select-none [-webkit-touch-callout:none]" {...handlers}>
      <PageLevel {...props} parentId={null} depth={0} drag={drag} />
      {line && (
        <div
          aria-hidden
          data-testid="drop-line"
          className="pointer-events-none absolute right-0 z-10 h-0.5 -translate-y-1/2 rounded-full bg-accent"
          style={{ top: line.y, left: line.left + 8 }}
        >
          <span className="absolute top-1/2 -left-2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-accent bg-canvas" />
        </div>
      )}
      {drag && <DraggedPage drag={drag} nodes={props.nodes} />}
    </div>
  )
}

function findNode(nodes: TreeNode[], id: string): TreeNode | undefined {
  for (const n of nodes) {
    const found = n.page.id === id ? n : findNode(n.children, id)
    if (found) return found
  }
}

function countSubpages(node: TreeNode): number {
  return node.children.reduce((sum, n) => sum + 1 + countSubpages(n), 0)
}

/** Follows the pointer: the page, how many subpages come along, and where it goes if released. */
function DraggedPage({
  drag: { id, x, y, touch, drop },
  nodes,
}: {
  drag: PageDrag
  nodes: TreeNode[]
}) {
  const node = findNode(nodes, id)
  if (!node) return null
  const subpages = countSubpages(node)
  const from = nodes.includes(node) ? null : node.page.parentId
  const into = drop?.parentId ? findNode(nodes, drop.parentId) : undefined
  return createPortal(
    <div
      aria-hidden
      data-testid="dragged-page"
      className="pointer-events-none fixed z-50 w-max max-w-60 rounded-lg border border-accent bg-surface px-3 py-2 text-sm shadow-lg"
      style={{
        // Above a finger, which would cover it.
        top: touch ? y - 76 : y + 14,
        left: Math.max(8, Math.min(x + 14, window.innerWidth - 248)),
      }}
    >
      <div className="flex items-center gap-2">
        <PageIcon page={node.page} />
        <span className="truncate font-medium">{pageTitle(node.page)}</span>
        {subpages > 0 && (
          <span className="shrink-0 text-xs text-muted">
            +{subpages} {subpages === 1 ? "subpage" : "subpages"}
          </span>
        )}
      </div>
      {drop && drop.parentId !== from && (
        <div className="truncate text-xs text-accent">
          {into ? `Into ${pageTitle(into.page)}` : "To the top level"}
        </div>
      )}
    </div>,
    document.body,
  )
}

function PageLevel({
  nodes,
  currentId,
  draftId,
  parentId,
  depth,
  drag,
}: LevelProps & { parentId: string | null; depth: number; drag: PageDrag | null }) {
  const collapsed = useCollapsed()
  const createPage = useCreatePage()
  const drop = drag?.drop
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
          <li key={page.id} className={page.id === drag?.id ? "opacity-40" : ""}>
            <div
              data-current={current || undefined}
              data-page-row={page.id}
              data-parent={parentId ?? undefined}
              data-depth={depth}
              data-drop-parent={drop?.parentId === page.id || undefined}
              className={`group flex items-center rounded-lg ${current ? "font-semibold" : ""} ${
                drop?.parentId === page.id
                  ? // Outlined when dropped on it, only tinted when the line shows the exact place.
                    `bg-accent/20 ${drop.line ? "" : "outline-2 -outline-offset-2 outline-accent"}`
                  : current
                    ? "bg-selected"
                    : drag
                      ? ""
                      : "hover:bg-surface"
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
                draggable={false}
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
                <PageLevel
                  nodes={children}
                  currentId={currentId}
                  draftId={draftId}
                  parentId={page.id}
                  depth={depth + 1}
                  drag={drag}
                />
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
