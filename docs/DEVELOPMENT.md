# Development

Requires Node 22 (see `.nvmrc`) and pnpm (`corepack enable`).

```sh
pnpm install
cp apps/server/.env.example apps/server/.env   # optional
pnpm dev          # web app on http://localhost:5173, server on :3000 (Vite proxies /api and /sync)
```

`pnpm dev` runs the server with `DEV_MODE=true`: no setup token and no two-factor, just a
username and password. Never set `DEV_MODE` on a server others can reach. Data is stored in
`apps/server/data/`; delete it to start over.

Without it (production), the server prints a setup token in its log on first start. Open the
app, enter the token and create the first account. Two-factor is set up at the first sign-in.

## Checks

```sh
pnpm lint
pnpm format:check   # or `pnpm format` to fix
pnpm typecheck
pnpm test           # unit and API tests (Vitest)
pnpm build          # builds web app + service worker, then the server
pnpm test:e2e       # Playwright tests against the production build (iPhone and Pixel sizes)
```

To run the production build locally (setup token and two-factor on):

```sh
pnpm build
WEB_ROOT=../web/dist/client pnpm start   # http://localhost:3000
```

## Layout

| Path | What |
|---|---|
| `apps/web` | TanStack Start app (React, TSX, Vite) in SPA mode. `scripts/generate-sw.js` builds the service worker after the Vite build |
| `apps/web/src/lib` | Sync (Yjs documents, IndexedDB, one shared WebSocket), auth state, workspace helpers |
| `apps/web/src/components/Editor.tsx` | TipTap editor bound to the page's Yjs document |
| `apps/server/src` | Fastify server: `/api` (auth, files, search, export), `/sync` (Hocuspocus), static web app |
| `packages/shared` | Document model (page tree, pins), content helpers (text, tasks, Markdown), API schemas |
| `deploy/` | Example Nginx config |

### How data flows

- The **workspace document** (one Yjs doc) holds the page tree: titles, parents, order, archived,
  pins and each page's count of open checklist items.
- Each **page document** holds the page content (`content`, a ProseMirror fragment written by TipTap).
- Devices keep a copy of every opened document in IndexedDB and sync over `/sync` when online.
  Pinned pages are kept downloaded so lists work without signal.
- The server stores documents in SQLite and derives the `pages` table and the full-text index
  (`search_fts`, trigram tokenizer) from them. Those can always be rebuilt from the documents.
- Photos and files are uploaded over HTTP, stored by content hash in `DATA_DIR/files`, and referenced
  from the page content by id. Photos are resized and stripped of EXIF (location) data.

## Running in production

```sh
docker compose up -d --build   # builds the image from this checkout
docker compose logs cnotes     # first start: shows the setup token
```

CI also publishes `ghcr.io/cedernaes/cnotes` from `main`. While the repository is private, pulling it
needs `docker login ghcr.io` with a GitHub token that has `read:packages`.

The server listens on port 3000 and stores everything in `./data`. Put it behind Nginx using
`deploy/nginx.conf` (WebSocket upgrade on `/sync`, 50 MB uploads). Settings are environment
variables, see `apps/server/.env.example`.

### Backups

- The database is backed up every day into `data/backups/` (14 kept by default).
- Copy `data/backups/`, `data/files/` and `data/secret.key` off the server, for example with restic
  or rclone. `secret.key` is needed to read the two-factor secrets; without it, people set up
  two-factor again.
- To restore: stop Cnotes, copy a backup to `data/cnotes.sqlite` (remove `cnotes.sqlite-wal` and
  `-shm`), restore `files/` and `secret.key`, start Cnotes.
- Settings → Export everything downloads all pages as Markdown with attachments.

All source files carry `SPDX-License-Identifier: AGPL-3.0-or-later`.
