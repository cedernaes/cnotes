import type { PageMeta } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"

export function pageTitle(p: Pick<PageMeta, "title">): string {
  return p.title.trim() || "Untitled"
}

/** Emoji and title as plain text, for places that can't hold elements. */
export function pageLabel(p: Pick<PageMeta, "title" | "emoji">): string {
  return p.emoji ? `${p.emoji} ${pageTitle(p)}` : pageTitle(p)
}

/** Emoji and title. Screen readers only hear the title. */
export function PageName({ page }: { page: Pick<PageMeta, "title" | "emoji"> }) {
  return (
    <>
      {page.emoji && (
        <span aria-hidden className="mr-1.5">
          {page.emoji}
        </span>
      )}
      <span className={page.title.trim() ? "" : "text-stone-400"}>{pageTitle(page)}</span>
    </>
  )
}

/** The page's emoji, or a plain page symbol. Sized by the surrounding text. */
export function PageIcon({ page }: { page: Pick<PageMeta, "emoji"> }) {
  return (
    page.emoji || (
      <svg
        viewBox="0 0 24 24"
        className="h-[1.15em] w-[1.15em] text-stone-400"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M6 3h9l4 4v14H6zM14 3v5h5" />
      </svg>
    )
  )
}

export function OpenTasks({ count }: { count: number }) {
  if (!count) return null
  return (
    <span
      className="ml-auto rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900 dark:text-amber-100"
      title={`${count} left to do`}
    >
      {count}
    </span>
  )
}

export function PageRow({ page, extra }: { page: PageMeta; extra?: ReactNode }) {
  return (
    <Link
      to="/p/$pageId"
      params={{ pageId: page.id }}
      className="flex min-h-12 items-center gap-2 rounded-lg px-3 hover:bg-stone-100 dark:hover:bg-stone-800"
    >
      <span>
        <PageName page={page} />
      </span>
      {extra}
      <OpenTasks count={page.openTasks} />
    </Link>
  )
}
