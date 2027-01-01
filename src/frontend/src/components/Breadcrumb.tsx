import type { PageMeta } from "@cnotes/shared"
import { Link } from "@tanstack/react-router"
import { useCallback, useRef, useState } from "react"
import { useDismiss } from "../lib/useDismiss"
import { PageName } from "./PageLink"

/** The way down to the open page. Clicking the open page lists its subpages, if it has any. */
export function Breadcrumb({
  path,
  page,
  subpages,
}: {
  /** The pages above, from the top level down. */
  path: PageMeta[]
  page: PageMeta
  subpages: PageMeta[]
}) {
  return (
    <nav aria-label="Breadcrumb" className="relative text-sm text-stone-500">
      <ol className="flex flex-wrap gap-x-1">
        <li className="flex gap-1">
          <Link to="/" className="hover:underline">
            Home
          </Link>
          <span aria-hidden>/</span>
        </li>
        {path.map((p) => (
          <li key={p.id} className="flex min-w-0 gap-1">
            <Link
              to="/p/$pageId"
              params={{ pageId: p.id }}
              className="min-w-0 truncate hover:underline"
            >
              <PageName page={p} />
            </Link>
            <span aria-hidden>/</span>
          </li>
        ))}
        <li
          aria-current="page"
          // The button's padding is for the finger; the margin keeps the text in place.
          className={`min-w-0 font-medium text-stone-700 lg:relative dark:text-stone-300 ${
            subpages.length > 0 ? "-mx-1.5" : ""
          }`}
        >
          {subpages.length > 0 ? (
            <Subpages page={page} subpages={subpages} />
          ) : (
            <span className="block truncate">
              <PageName page={page} />
            </span>
          )}
        </li>
      </ol>
    </nav>
  )
}

function Subpages({ page, subpages }: { page: PageMeta; subpages: PageMeta[] }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useDismiss(
    open,
    useCallback(() => setOpen(false), []),
    root,
    button,
  )
  return (
    <div ref={root}>
      <button
        ref={button}
        type="button"
        title="Show subpages"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="-my-2 flex max-w-full items-center gap-1 rounded-lg px-1.5 py-2 hover:bg-stone-200 dark:hover:bg-stone-800"
      >
        <span className="min-w-0 truncate">
          <PageName page={page} />
        </span>
        <svg
          viewBox="0 0 24 24"
          className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <ul
          aria-label="Subpages"
          className="absolute top-full left-0 z-30 mt-2 max-h-80 w-72 max-w-full overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-lg lg:max-w-none dark:border-stone-700 dark:bg-stone-800"
        >
          {subpages.map((p) => (
            <li key={p.id}>
              <Link
                to="/p/$pageId"
                params={{ pageId: p.id }}
                className="flex min-h-11 items-center px-4 hover:bg-stone-100 dark:hover:bg-stone-700"
              >
                <span className="min-w-0 truncate">
                  <PageName page={p} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
