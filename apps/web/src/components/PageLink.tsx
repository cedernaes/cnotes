// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageMeta } from '@cnotes/shared'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

export function pageTitle(p: Pick<PageMeta, 'title'>): string {
  return p.title.trim() || 'Untitled'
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
      <span className={page.title.trim() ? '' : 'text-stone-400'}>{pageTitle(page)}</span>
      {extra}
      <OpenTasks count={page.openTasks} />
    </Link>
  )
}
