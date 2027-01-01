import { buildTree } from "@cnotes/shared"
import { createFileRoute } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { PageRow } from "../components/PageLink"
import { PageTree } from "../components/PageTree"
import { Button, SectionTitle } from "../components/ui"
import { useCreatePage } from "../lib/useCreatePage"
import { usePages } from "../lib/workspace"

export const Route = createFileRoute("/pages")({
  component: Pages,
})

function Pages() {
  const pages = usePages()
  const createPage = useCreatePage()
  const [showArchived, setShowArchived] = useState(false)
  const tree = useMemo(() => buildTree(pages), [pages])
  const archived = useMemo(
    () => pages.filter((p) => p.archived).sort((a, b) => b.updatedAt - a.updatedAt),
    [pages],
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Pages</h1>
        <Button onClick={() => createPage()}>New page</Button>
      </div>
      {tree.length ? (
        <nav data-testid="page-tree" className="-mx-3">
          <PageTree nodes={tree} />
        </nav>
      ) : (
        <p className="text-sm text-stone-500">No pages yet.</p>
      )}
      {archived.length > 0 && (
        <section>
          <button
            className="mb-2 text-sm text-stone-500 underline"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? "Hide" : "Show"} archived ({archived.length})
          </button>
          {showArchived && (
            <div className="-mx-3 opacity-70">
              <SectionTitle>Archived</SectionTitle>
              {archived.map((p) => (
                <PageRow key={p.id} page={p} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
