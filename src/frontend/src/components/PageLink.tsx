import type { PageMeta } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import { FileText } from "lucide-react"
import type { ReactNode } from "react"
import { pageIcon } from "../lib/pageIcons"

export function pageTitle(p: Pick<PageMeta, "title">): string {
  return p.title.trim() || "Untitled"
}

/** Icon (if the page has one) and title. Screen readers only hear the title. */
export function PageName({
  page,
}: {
  page: Pick<PageMeta, "title" | "icon" | "emoji"> & Partial<Pick<PageMeta, "type">>
}) {
  return (
    <>
      {(page.icon || page.emoji || pageIcon(page)) && (
        <span aria-hidden className="mr-1.5 inline-block align-[-0.15em]">
          <PageIcon page={page} />
        </span>
      )}
      <span className={page.title.trim() ? "" : "text-muted"}>{pageTitle(page)}</span>
    </>
  )
}

/** The page's icon, or a plain page symbol. Sized by the surrounding text. */
export function PageIcon({
  page,
}: {
  page: Pick<PageMeta, "icon" | "emoji"> & Partial<Pick<PageMeta, "type">>
}) {
  const found = pageIcon(page)
  // An emoji from before pages had icons, without its colors.
  if (!found && page.emoji) return <span className="leading-none grayscale">{page.emoji}</span>
  const Icon = found?.Icon ?? FileText
  return <Icon className="h-[1.15em] w-[1.15em] text-muted" strokeWidth={1.7} aria-hidden />
}

export function OpenTasks({ count }: { count: number }) {
  if (!count) return null
  return (
    <span
      className="ml-auto px-1 text-sm font-medium text-accent tabular-nums"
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
      className="flex min-h-12 items-center gap-2 rounded-lg px-3 hover:bg-surface"
    >
      <span>
        <PageName page={page} />
      </span>
      {extra}
      <OpenTasks count={page.openTasks} />
    </Link>
  )
}
