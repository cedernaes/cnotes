import { Link, useLocation } from "@tanstack/react-router"
import type { MouseEvent } from "react"
import { useTyping } from "../lib/keyboard"
import { useCreatePage } from "../lib/useCreatePage"
import { SEARCH_INPUT_ID } from "../routes/search"

/**
 * Main navigation on small screens, within reach of the thumb. Every tab is a screen of its own,
 * and the bar stays in place on all of them. Creating a page is an action and not a place to go,
 * so it's a separate button above the bar.
 */
export function BottomBar() {
  const path = useLocation({ select: (l) => l.pathname })
  const createPage = useCreatePage()
  const typing = useTyping()
  const onSearch = path === "/search"
  // Leaves room for writing. The search screen is short, so the bar can stay there.
  if (typing && !onSearch) return null

  return (
    <>
      {(path === "/" || path === "/pages") && (
        <button
          type="button"
          aria-label="New page"
          onClick={() => createPage()}
          className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-900 text-white shadow-lg lg:hidden dark:bg-stone-100 dark:text-stone-900"
        >
          <Icon path="M12 5v14M5 12h14" />
        </button>
      )}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-stone-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-stone-700 dark:bg-stone-900/95"
      >
        <ul className="mx-auto grid max-w-2xl grid-cols-3">
          <Tab
            to="/"
            label="Home"
            icon="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"
            active={path === "/"}
          />
          <Tab
            to="/pages"
            label="Pages"
            icon="M6 3h9l5 5v13H6zM14 3v6h6M9 13h8M9 17h8"
            // A page belongs under Pages, however you got to it.
            active={path === "/pages" || path === "/archived" || path.startsWith("/p/")}
          />
          <Tab
            to="/search"
            label="Search"
            icon="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3"
            active={onSearch}
            onClick={(e) => {
              if (!onSearch) return
              e.preventDefault()
              document.getElementById(SEARCH_INPUT_ID)?.focus()
            }}
          />
        </ul>
      </nav>
    </>
  )
}

function Tab({
  to,
  label,
  icon,
  active,
  onClick,
}: {
  to: "/" | "/pages" | "/search"
  label: string
  icon: string
  active: boolean
  onClick?: (e: MouseEvent) => void
}) {
  return (
    <li>
      <Link
        to={to}
        onClick={onClick}
        data-active={active || undefined}
        className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${
          active
            ? "font-semibold text-stone-900 dark:text-white"
            : "text-stone-600 dark:text-stone-400"
        }`}
      >
        <span
          className={`flex h-7 w-14 items-center justify-center rounded-full ${
            active ? "bg-amber-100 dark:bg-amber-900/60" : ""
          }`}
        >
          <Icon path={icon} />
        </span>
        {label}
      </Link>
    </li>
  )
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={path} />
    </svg>
  )
}
