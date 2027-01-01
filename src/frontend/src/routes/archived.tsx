import { createFileRoute } from "@tanstack/react-router"
import { useMemo } from "react"
import { PageRow } from "../components/PageLink"
import { usePages, useWorkspaceReady } from "../lib/workspace"

export const Route = createFileRoute("/archived")({
  component: Archived,
})

function Archived() {
  const pages = usePages()
  const ready = useWorkspaceReady()
  const archived = useMemo(
    () => pages.filter((p) => p.archived).sort((a, b) => b.updatedAt - a.updatedAt),
    [pages],
  )
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Archived pages</h1>
        <p className="text-sm text-stone-500">
          Open a page and choose “Restore from archive” in its menu to bring it back.
        </p>
      </div>
      {archived.length ? (
        <div data-testid="archived" className="-mx-3">
          {archived.map((p) => (
            <PageRow key={p.id} page={p} />
          ))}
        </div>
      ) : (
        ready && <p className="text-sm text-stone-500">No archived pages.</p>
      )}
    </div>
  )
}
