# Development

Requires Node 22 (see `.nvmrc`) and pnpm (`corepack enable`).

```sh
pnpm install
pnpm dev          # web app on http://localhost:5173, server on :3000 (Vite proxies /api and /sync)
```

## Checks

```sh
pnpm lint
pnpm format:check   # or `pnpm format` to fix
pnpm typecheck
pnpm test           # unit tests (Vitest)
pnpm build          # builds web app + service worker, then the server
pnpm test:e2e       # Playwright smoke tests against the production build
```

## Layout

| Path | What |
|---|---|
| `apps/web` | TanStack Start app (React, TSX, Vite) in SPA mode. `scripts/generate-sw.js` builds the service worker after the Vite build |
| `apps/server` | Fastify server: JSON API under `/api`, sync under `/sync` (coming), and serves the built web app |
| `packages/shared` | Types and schemas shared by both |
| `deploy/` | Example Nginx config |

## Running in production

```sh
docker compose up -d
```

The server listens on port 3000 and stores everything in `./data`. Put it behind Nginx using
`deploy/nginx.conf`. Settings are environment variables, see `apps/server/.env.example`.

All source files carry `SPDX-License-Identifier: AGPL-3.0-or-later`.
