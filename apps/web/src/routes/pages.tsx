// SPDX-License-Identifier: AGPL-3.0-or-later
import { buildTree, type TreeNode } from '@cnotes/shared'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { PageRow } from '../components/PageLink'
import { Button, SectionTitle } from '../components/ui'
import { useCreatePage } from '../lib/useCreatePage'
import { usePages } from '../lib/workspace'

export const Route = createFileRoute('/pages')({
  component: Pages,
})

function Tree({ nodes, depth = 0 }: { nodes: TreeNode[]; depth?: number }) {
  return (
    <ul>
      {nodes.map((n) => (
        <li
          key={n.page.id}
          style={{ paddingLeft: depth ? 16 : 0 }}
          className={depth ? 'border-l border-stone-200 dark:border-stone-700' : ''}
        >
          <PageRow page={n.page} />
          {n.children.length > 0 && <Tree nodes={n.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  )
}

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
          <Tree nodes={tree} />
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
            {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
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
