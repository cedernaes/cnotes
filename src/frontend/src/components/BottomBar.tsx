import { Link } from "@tanstack/react-router"
import { useTyping } from "../lib/keyboard"
import { useCreatePage } from "../lib/useCreatePage"

/** Main navigation on small screens, within reach of the thumb. Hidden while typing. */
export function BottomBar({
  onOpenPages,
  onOpenSearch,
}: {
  onOpenPages: () => void
  onOpenSearch: () => void
}) {
  const createPage = useCreatePage()
  const typing = useTyping()
  if (typing) return null
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-stone-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden dark:border-stone-700 dark:bg-stone-900/95"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-4">
        <li>
          <Link
            to="/"
            activeOptions={{ exact: true }}
            activeProps={{ className: "font-semibold text-stone-900 dark:text-white" }}
            inactiveProps={{ className: "text-stone-500" }}
            className={ITEM}
          >
            <Icon path="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
            Home
          </Link>
        </li>
        <li>
          <BarButton
            label="Pages"
            path="M6 3h9l5 5v13H6zM14 3v6h6M9 13h8M9 17h8"
            opensDialog
            onClick={onOpenPages}
          />
        </li>
        <li>
          <BarButton
            label="Search"
            path="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3"
            opensDialog
            onClick={onOpenSearch}
          />
        </li>
        <li>
          <BarButton label="New" path="M12 5v14M5 12h14" onClick={() => createPage()} />
        </li>
      </ul>
    </nav>
  )
}

const ITEM = "flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs"

function BarButton({
  label,
  path,
  opensDialog,
  onClick,
}: {
  label: string
  path: string
  opensDialog?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-haspopup={opensDialog ? "dialog" : undefined}
      onClick={onClick}
      className={`${ITEM} text-stone-500`}
    >
      <Icon path={path} />
      {label}
    </button>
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
