import { pagePath, type PageMeta } from "@cnotes/shared"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useMemo } from "react"
import { OpenTasks, PageIcon, pageLabel, PageName, pageTitle } from "../components/PageLink"
import { formatRelative, SectionTitle } from "../components/ui"
import { useUser } from "../lib/auth"
import { isNews, useOpened } from "../lib/opened"
import { useUsers } from "../lib/users"
import { usePages, usePinned, useWorkspaceReady } from "../lib/workspace"

const OPENED_COUNT = 5
const NEWS_COUNT = 3

export const Route = createFileRoute("/")({
  component: Home,
})

function Home() {
  const pages = usePages()
  const pinned = usePinned()
  const user = useUser()
  const users = useUsers()
  const opened = useOpened(user.id)
  const ready = useWorkspaceReady()

  const pinnedPages = useMemo(() => {
    const byId = new Map(pages.map((p) => [p.id, p]))
    return pinned.flatMap((id) => byId.get(id) ?? []).filter((p) => !p.archived)
  }, [pages, pinned])
  const recent = useMemo(
    () =>
      pages
        .filter((p) => !p.archived && opened.pages[p.id] && !pinned.includes(p.id))
        .sort((a, b) => opened.pages[b.id]! - opened.pages[a.id]!)
        .slice(0, OPENED_COUNT),
    [pages, pinned, opened],
  )
  const news = useMemo(
    () =>
      pages
        .filter((p) => !p.archived && isNews(p, user.id, opened))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, NEWS_COUNT),
    [pages, user.id, opened],
  )
  const location = (p: PageMeta) => {
    const above = pagePath(pages, p.id).slice(0, -1).map(pageLabel).join(" / ")
    return above && ` · in ${above}`
  }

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
        <SectionTitle>Recently opened</SectionTitle>
        {recent.length ? (
          <PageList
            testId="recent"
            pages={recent}
            detail={(p) => `${formatRelative(opened.pages[p.id]!)}${location(p)}`}
          />
        ) : (
          ready && <p className="text-sm text-stone-500">Pages you open show up here.</p>
        )}
      </section>
      {/* Last, so that the sections above stay in the same place when there's no news. */}
      {news.length > 0 && (
        <section>
          <SectionTitle>Updated by others</SectionTitle>
          <PageList
            testId="news"
            pages={news}
            detail={(p) => {
              const name = users.find((u) => u.id === p.updatedBy)?.displayName
              return `${formatRelative(p.updatedAt)}${name ? ` by ${name}` : ""}${location(p)}`
            }}
          />
        </section>
      )}
    </div>
  )
}

function PageList({
  pages,
  detail,
  testId,
}: {
  pages: PageMeta[]
  detail: (page: PageMeta) => string
  testId: string
}) {
  return (
    <ul
      data-testid={testId}
      className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white dark:divide-stone-700 dark:border-stone-700 dark:bg-stone-800"
    >
      {pages.map((p) => (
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
              <span className="block truncate text-xs text-stone-500">{detail(p)}</span>
            </span>
            <OpenTasks count={p.openTasks} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
