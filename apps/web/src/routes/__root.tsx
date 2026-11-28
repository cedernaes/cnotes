// SPDX-License-Identifier: AGPL-3.0-or-later
/// <reference types="vite/client" />
import { APP_NAME } from '@cnotes/shared'
import {
  ClientOnly,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { UpdatePrompt } from '../components/UpdatePrompt'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#1c1917' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: APP_NAME },
      { title: APP_NAME },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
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
      <AppLayout />
    </ClientOnly>
  )
}

function AppLayout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
      <main className="flex-1 p-4 pb-24">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-stone-50/95 pb-[env(safe-area-inset-bottom)] dark:border-stone-700 dark:bg-stone-900/95">
        <ul className="mx-auto flex max-w-2xl justify-around">
          <NavItem to="/">Home</NavItem>
          <NavItem to="/about">About</NavItem>
        </ul>
      </nav>
      <UpdatePrompt />
    </div>
  )
}

function NavItem({ to, children }: { to: '/' | '/about'; children: ReactNode }) {
  return (
    <li>
      <Link
        to={to}
        className="block px-6 py-3 text-sm"
        activeProps={{ className: 'font-semibold' }}
        activeOptions={{ exact: true }}
      >
        {children}
      </Link>
    </li>
  )
}
