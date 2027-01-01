import type { SearchHit, SearchResponse } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import { useEffect, useMemo, useState } from "react"
import { PageName } from "./PageLink"
import { api } from "../lib/api"
import { usePages } from "../lib/workspace"

// eslint-disable-next-line no-control-regex
const HL = /\u0002([\s\S]*?)\u0003/g

/** Renders a snippet with highlight markers from the server, without using HTML. */
function Snippet({ text }: { text: string }) {
  const parts: (string | { mark: string })[] = []
  let last = 0
  for (const m of text.matchAll(HL)) {
    parts.push(text.slice(last, m.index))
    parts.push({ mark: m[1] ?? "" })
    last = m.index! + m[0].length
  }
  parts.push(text.slice(last))
  return (
    <span className="line-clamp-2 text-xs text-stone-600 dark:text-stone-400">
      {parts.map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <mark key={i} className="rounded bg-amber-200 px-0.5 text-inherit dark:bg-amber-700">
            {p.mark}
          </mark>
        ),
      )}
    </span>
  )
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

/** Pages matching the query: titles on this device right away, then page text from the server. */
export function SearchResults({
  query: q,
  onNavigate,
}: {
  query: string
  onNavigate?: () => void
}) {
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [offline, setOffline] = useState(false)
  const pages = usePages()

  // Instant title matches from the device; works offline too.
  const titleHits = useMemo(() => {
    const needle = fold(q.trim())
    if (!needle) return []
    return pages.filter((p) => !p.archived && fold(p.title).includes(needle)).slice(0, 20)
  }, [pages, q])

  useEffect(() => {
    const query = q.trim()
    if (!query) return
    const controller = new AbortController()
    const t = setTimeout(() => {
      api<SearchResponse>(`/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        .then((r) => {
          setHits(r.hits)
          setOffline(false)
        })
        .catch((err: unknown) => {
          if (!controller.signal.aborted && err instanceof TypeError) setOffline(true)
        })
    }, 200)
    return () => {
      clearTimeout(t)
      controller.abort()
    }
  }, [q])

  const emojiOf = (id: string) => pages.find((p) => p.id === id)?.emoji ?? ""
  const shownHits = q.trim() ? hits : null
  const fullTextOnly = (shownHits ?? []).filter((h) => !titleHits.some((t) => t.id === h.pageId))

  return (
    <div className="space-y-2">
      {offline && (
        <p className="px-2 text-sm text-stone-500">Offline: only page titles are searched.</p>
      )}
      <ul data-testid="search-results">
        {titleHits.map((p) => {
          const hit = shownHits?.find((h) => h.pageId === p.id)
          return (
            <li key={p.id}>
              <Link
                to="/p/$pageId"
                params={{ pageId: p.id }}
                onClick={onNavigate}
                className="block rounded-lg px-2 py-2 hover:bg-stone-200/70 dark:hover:bg-stone-800"
              >
                <span className="block font-medium">
                  <PageName page={p} />
                </span>
                {hit && <Snippet text={hit.snippet} />}
              </Link>
            </li>
          )
        })}
        {fullTextOnly.map((h) => (
          <li key={h.pageId}>
            <Link
              to="/p/$pageId"
              params={{ pageId: h.pageId }}
              onClick={onNavigate}
              className="block rounded-lg px-2 py-2 hover:bg-stone-200/70 dark:hover:bg-stone-800"
            >
              <span className="block font-medium">
                <PageName page={{ title: h.title, emoji: emojiOf(h.pageId) }} />
              </span>
              <Snippet text={h.snippet} />
            </Link>
          </li>
        ))}
      </ul>
      {shownHits && shownHits.length === 0 && titleHits.length === 0 && (
        <p className="px-2 text-sm text-stone-500">Nothing found.</p>
      )}
    </div>
  )
}
