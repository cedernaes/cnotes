// SPDX-License-Identifier: AGPL-3.0-or-later
import { createFileRoute } from '@tanstack/react-router'
import { useMemo } from 'react'
import { PageRow } from '../components/PageLink'
import { Button, SectionTitle } from '../components/ui'
import { useCreatePage } from '../lib/useCreatePage'
import { usePages, usePinned, useWorkspaceReady } from '../lib/workspace'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  const pages = usePages()
  const pinned = usePinned()
  const ready = useWorkspaceReady()
  const createPage = useCreatePage()

  const byId = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages])
  const pinnedPages = pinned.map((id) => byId.get(id)).filter((p) => p && !p.archived)
  const recent = useMemo(
    () =>
      pages
        .filter((p) => !p.archived && !pinned.includes(p.id))
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 8),
    [pages, pinned],
  )

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle>Pinned</SectionTitle>
        {pinnedPages.length ? (
          <div data-testid="pinned" className="-mx-3">
            {pinnedPages.map((p) => (
              <PageRow key={p!.id} page={p!} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-stone-500">
            {ready ? 'Pin a page (like your shopping list) to keep it here.' : 'Loading…'}
          </p>
        )}
      </section>
      <section>
        <SectionTitle>Recent</SectionTitle>
        {recent.length ? (
          <div className="-mx-3">
            {recent.map((p) => (
              <PageRow key={p.id} page={p} />
            ))}
          </div>
        ) : (
          ready && <p className="text-sm text-stone-500">No pages yet.</p>
        )}
      </section>
      <Button onClick={() => createPage()} className="w-full">
        New page
      </Button>
    </div>
  )
}
