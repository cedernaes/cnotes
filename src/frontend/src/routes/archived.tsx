import { ARCHIVE_DAYS } from "@cnotes/shared"
import { createFileRoute } from "@tanstack/react-router"
import { useMemo } from "react"
import { PageRow } from "../components/PageLink"
import { timeLeft } from "../lib/timeLeft"
import { usePages, useWorkspaceReady } from "../lib/workspace"

export const Route = createFileRoute("/archived")({
  component: Archived,
})

function Archived() {
  const pages = usePages()
  const ready = useWorkspaceReady()
  const archived = useMemo(
    () =>
      pages
        .filter((p) => p.archived)
        .sort((a, b) => (b.archivedAt || Infinity) - (a.archivedAt || Infinity) || 0),
    [pages],
  )
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Archived pages</h1>
        <p className="text-sm text-muted">
          Pages are deleted permanently after {ARCHIVE_DAYS} days in the archive. Open a page and
          choose “Restore from archive” in its menu to bring it back.
        </p>
      </div>
      {archived.length ? (
        <div data-testid="archived" className="-mx-3">
          {archived.map((p) => (
            <PageRow
              key={p.id}
              page={p}
              extra={<span className="ml-auto shrink-0 text-xs text-muted">{timeLeft(p)}</span>}
            />
          ))}
        </div>
      ) : (
        ready && <p className="text-sm text-muted">No archived pages.</p>
      )}
    </div>
  )
}
