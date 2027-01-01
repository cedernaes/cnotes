/// <reference types="vite/client" />
import { APP_NAME } from "@cnotes/shared"
import {
  ClientOnly,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router"
import { useEffect, useState, type ReactNode } from "react"
import { LoginScreen, SetupScreen } from "../components/AuthScreens"
import { PageDrawer, PageSidebar } from "../components/PageSidebar"
import { SyncIndicator } from "../components/SyncIndicator"
import { UpdatePrompt } from "../components/UpdatePrompt"
import { AuthProvider, useAuth } from "../lib/auth"
import { useBlurOnKeyboardClose } from "../lib/keyboard"
import { sync } from "../lib/sync"
import { usePinned } from "../lib/workspace"
import { pageDocName } from "@cnotes/shared"
import appCss from "../styles.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#1c1917" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: APP_NAME },
      { title: APP_NAME },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
  notFoundComponent: () => <p className="p-4">Page not found.</p>,
})

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

// The prerendered SPA shell has no route content, so the app itself renders
// only in the browser. This avoids hydration mismatches against the shell.
function RootLayout() {
  return (
    <ClientOnly fallback={null}>
      <AuthProvider>
        <AuthGate />
        <UpdatePrompt />
      </AuthProvider>
    </ClientOnly>
  )
}

function AuthGate() {
  const { status } = useAuth()
  if (status.kind === "loading") return null
  if (status.kind === "setup") return <SetupScreen tokenRequired={status.tokenRequired} />
  if (status.kind === "signedOut") return <LoginScreen />
  return <AppLayout />
}

/** Keeps pinned pages downloaded, so lists work in the shop without signal. */
function KeepPinnedOffline() {
  const pinned = usePinned()
  useEffect(() => {
    const names = pinned.map(pageDocName)
    names.forEach((n) => sync.retain(n))
    return () => names.forEach((n) => sync.release(n))
  }, [pinned])
  return null
}

function AppLayout() {
  useBlurOnKeyboardClose()
  const [drawerOpen, setDrawerOpen] = useState(false)
  useEffect(() => {
    // Warn before closing the tab with changes the server hasn't confirmed yet.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (sync.hasUnsyncedChanges() && navigator.onLine) e.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [])

  return (
    <div className="lg:pl-72">
      <KeepPinnedOffline />
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-72 border-r border-stone-200 bg-stone-100 lg:block dark:border-stone-800 dark:bg-stone-950">
        <PageSidebar />
      </aside>
      {drawerOpen && <PageDrawer onClose={() => setDrawerOpen(false)} />}
      <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200 bg-stone-50/95 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur dark:border-stone-800 dark:bg-stone-900/95">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Show page overview"
              aria-haspopup="dialog"
              onClick={() => setDrawerOpen(true)}
              className="-my-2 -ml-2.5 flex h-10 w-10 items-center justify-center rounded-lg hover:bg-stone-200 lg:hidden dark:hover:bg-stone-800"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <Link to="/" className="font-semibold">
              {APP_NAME}
            </Link>
          </div>
          <SyncIndicator />
        </header>
        <main className="flex-1 px-4 pb-28 pt-4">
          <Outlet />
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-20 lg:left-72 border-t border-stone-200 bg-stone-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-stone-700 dark:bg-stone-900/95">
          <ul className="mx-auto grid max-w-2xl grid-cols-4">
            <NavItem
              to="/"
              label="Home"
              icon="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"
            />
            <NavItem to="/pages" label="Pages" icon="M6 3h9l5 5v13H6zM14 3v6h6M9 13h8M9 17h8" />
            <NavItem
              to="/search"
              label="Search"
              icon="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.3-4.3"
            />
            <NavItem
              to="/settings"
              label="Settings"
              icon="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
            />
          </ul>
        </nav>
      </div>
    </div>
  )
}

function NavItem({
  to,
  label,
  icon,
}: {
  to: "/" | "/pages" | "/search" | "/settings"
  label: string
  icon: string
}) {
  return (
    <li>
      <Link
        to={to}
        className="flex flex-col items-center gap-0.5 py-2 text-xs text-stone-500"
        activeProps={{ className: "text-stone-900 dark:text-white font-semibold" }}
        activeOptions={{ exact: to === "/" }}
      >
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
          <path d={icon} />
        </svg>
        {label}
      </Link>
    </li>
  )
}
