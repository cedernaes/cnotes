// SPDX-License-Identifier: AGPL-3.0-or-later
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  // TanStack Start prerenders the SPA shell through a Vite preview server.
  // Bind it to IPv4 explicitly: in Docker, "localhost" can resolve to ::1
  // while the prerenderer connects to 127.0.0.1.
  preview: { host: '127.0.0.1' },
  server: {
    proxy: {
      // The Fastify server (pnpm --filter @cnotes/server dev). Keep the Host
      // header (changeOrigin: false) so the server's same-origin check passes.
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false },
      '/sync': { target: 'ws://127.0.0.1:3000', ws: true, changeOrigin: false },
    },
  },
  plugins: [
    tailwindcss(),
    // SPA mode: the app is built to static files with a prerendered shell
    // (dist/client/_shell.html), served by the Fastify server. See docs/PLAN.md 4.3.
    tanstackStart({ spa: { enabled: true } }),
    viteReact(),
  ],
})
