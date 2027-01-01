import { buildTree } from "@cnotes/shared"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useMemo } from "react"
import { PageTree } from "../components/PageTree"
import { usePages, useWorkspaceReady } from "../lib/workspace"

export const Route = createFileRoute("/pages")({
  component: Pages,
})

/** The page hierarchy on small screens. Wide screens have it in the side panel. */
function Pages() {
  const pages = usePages()
  const ready = useWorkspaceReady()
  const tree = useMemo(() => buildTree(pages), [pages])
  const archivedCount = pages.filter((p) => p.archived).length
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Pages</h1>
      {tree.length ? (
        <nav aria-label="All pages" className="-mx-2">
          <PageTree nodes={tree} />
        </nav>
      ) : (
        ready && <p className="text-sm text-stone-500">No pages yet.</p>
      )}
      {archivedCount > 0 && (
        <Link
          to="/archived"
          className="inline-flex min-h-11 items-center text-sm text-stone-500 hover:underline"
        >
          Archived ({archivedCount})
        </Link>
      )}
    </div>
  )
}
