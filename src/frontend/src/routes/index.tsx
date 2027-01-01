import { pagePath } from "@cnotes/shared"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useMemo } from "react"
import { OpenTasks, PageIcon, pageLabel, PageName, pageTitle } from "../components/PageLink"
import { Button, formatRelative, SectionTitle } from "../components/ui"
import { useCreatePage } from "../lib/useCreatePage"
import { useUsers } from "../lib/users"
import { usePages, usePinned, useWorkspaceReady } from "../lib/workspace"

const RECENT_COUNT = 3

export const Route = createFileRoute("/")({
  component: Home,
})

function Home() {
  const pages = usePages()
  const pinned = usePinned()
  const users = useUsers()
  const ready = useWorkspaceReady()
  const createPage = useCreatePage()

  const pinnedPages = useMemo(() => {
    const byId = new Map(pages.map((p) => [p.id, p]))
    return pinned.flatMap((id) => byId.get(id) ?? []).filter((p) => !p.archived)
  }, [pages, pinned])
  const recent = useMemo(
    () =>
      pages
        .filter((p) => !p.archived)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, RECENT_COUNT),
    [pages],
  )

  return (
    <div className="space-y-8">
      <h1 className="sr-only">Home</h1>
      <section>
        <SectionTitle>Pinned</SectionTitle>
        {pinnedPages.length ? (
          <div
            data-testid="pinned"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4"
          >
            {pinnedPages.map((p) => (
              <Link
                key={p.id}
                to="/p/$pageId"
                params={{ pageId: p.id }}
                className="flex min-h-24 flex-col justify-between gap-2 rounded-xl border border-stone-200 bg-white p-3 shadow-sm hover:border-stone-400 dark:border-stone-700 dark:bg-stone-800 dark:hover:border-stone-500"
              >
                <span className="flex items-start">
                  <span aria-hidden className="flex h-8 items-center text-2xl">
                    <PageIcon page={p} />
                  </span>
                  <OpenTasks count={p.openTasks} />
                </span>
                <span className="line-clamp-2 font-medium break-words">{pageTitle(p)}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-stone-500">
            {ready
              ? "Nothing pinned yet. Open a page and choose “Pin to Home” in its menu."
              : "Loading…"}
          </p>
        )}
      </section>
      <section>
        <SectionTitle>Recently edited</SectionTitle>
        {recent.length ? (
          <ul
            data-testid="recent"
            className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white dark:divide-stone-700 dark:border-stone-700 dark:bg-stone-800"
          >
            {recent.map((p) => {
              const above = pagePath(pages, p.id).slice(0, -1).map(pageLabel).join(" / ")
              const editedBy = users.find((u) => u.id === p.updatedBy)?.displayName
              return (
                <li key={p.id}>
                  <Link
                    to="/p/$pageId"
                    params={{ pageId: p.id }}
                    className="flex items-center gap-3 px-3 py-2.5 hover:bg-stone-100 dark:hover:bg-stone-700"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        <PageName page={p} />
                      </span>
                      <span className="block truncate text-xs text-stone-500">
                        {formatRelative(p.updatedAt)}
                        {editedBy && ` by ${editedBy}`}
                        {above && ` · in ${above}`}
                      </span>
                    </span>
                    <OpenTasks count={p.openTasks} />
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          ready && <p className="text-sm text-stone-500">No pages yet.</p>
        )}
      </section>
      <Button variant="secondary" onClick={() => createPage()}>
        New page
      </Button>
    </div>
  )
}
