import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { SearchResults } from "../components/SearchResults"

export const SEARCH_INPUT_ID = "search-pages"

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>): { q?: string } =>
    typeof s.q === "string" ? { q: s.q } : {},
  component: Search,
})

/** Search on small screens. Wide screens have it in the side panel. */
function Search() {
  const { q: initial = "" } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [query, setQuery] = useState(initial)

  // Keep the query in the address, so that going back from a result shows the results again.
  useEffect(() => {
    void navigate({ search: query.trim() ? { q: query } : {}, replace: true })
  }, [query, navigate])

  return (
    <div className="space-y-3">
      <h1 className="sr-only">Search</h1>
      <input
        id={SEARCH_INPUT_ID}
        type="search"
        enterKeyHint="search"
        autoFocus={!initial}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Results show while typing, so Enter only needs to put the keyboard away.
          if (e.key === "Enter") e.currentTarget.blur()
        }}
        placeholder="Search all pages"
        aria-label="Search"
        className="block min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-base dark:border-stone-600 dark:bg-stone-800"
      />
      {query.trim() && (
        <div className="-mx-2">
          <SearchResults query={query} />
        </div>
      )}
    </div>
  )
}
