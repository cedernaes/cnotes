// SPDX-License-Identifier: AGPL-3.0-or-later
// Generates the service worker after `vite build`, once TanStack Start has
// prerendered the SPA shell (_shell.html), so the shell is precached too.
import { generateSW } from 'workbox-build'

const { count, size, warnings } = await generateSW({
  globDirectory: 'dist/client',
  globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
  swDest: 'dist/client/sw.js',
  // Hashed file names already bust caches.
  dontCacheBustURLsMatching: /^assets\//,
  // Any app route opens the cached shell when offline.
  navigateFallback: '/_shell.html',
  navigateFallbackDenylist: [/^\/api\//, /^\/sync/],
  // New versions wait until the user taps "Reload" (see UpdatePrompt).
  skipWaiting: false,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  // Photos and files: once viewed, available offline. They never change.
  runtimeCaching: [
    {
      urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/files/'),
      handler: 'CacheFirst',
      options: {
        cacheName: 'cnotes-files',
        expiration: { maxEntries: 500, purgeOnQuotaError: true },
        cacheableResponse: { statuses: [200] },
      },
    },
  ],
  sourcemap: false,
})

for (const w of warnings) console.warn(w)
console.log(`Service worker precaches ${count} files (${(size / 1024).toFixed(1)} KiB)`)
