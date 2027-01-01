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
import { useEffect, type ReactNode } from "react"
import { LoginScreen, SetupScreen } from "../components/AuthScreens"
import { BottomBar } from "../components/BottomBar"
import { PageSidebar, SETTINGS_ICON } from "../components/PageSidebar"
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
      <div className="mx-auto flex min-h-dvh max-w-2xl flex-col lg:mx-0 lg:max-w-5xl">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-stone-200 bg-stone-50/95 px-4 pb-2 lg:px-8 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur dark:border-stone-800 dark:bg-stone-900/95">
          <Link to="/" className="font-semibold">
            {APP_NAME}
          </Link>
          <div className="flex items-center gap-3">
            <SyncIndicator />
            <Link
              to="/settings"
              aria-label="Settings"
              title="Settings"
              className="-my-2 -mr-2.5 flex h-11 w-11 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-200 lg:hidden dark:text-stone-400 dark:hover:bg-stone-800"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d={SETTINGS_ICON} />
              </svg>
            </Link>
          </div>
        </header>
        <main className="flex-1 px-4 pt-4 pb-[calc(9rem+env(safe-area-inset-bottom))] lg:px-8">
          <Outlet />
        </main>
        <BottomBar />
      </div>
    </div>
  )
}
