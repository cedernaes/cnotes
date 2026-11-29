# cnotes: architecture and roadmap plan

Status: draft for review (updated 2026-11-28 with the family's answers)

cnotes is a self-hosted, Notion-like app for household information: shopping and packing lists, notes, manuals and anything else we want to find again. It is mobile first, works offline, lets both of us edit the same page at once, and is licensed AGPL-3.0-or-later.

This document proposes the architecture, stack, data model and a phased roadmap. Decisions already made are listed in section 1; remaining open questions are at the end.

---

## 1. Context and decisions so far

| Topic | Decision |
|---|---|
| Users | Two people, each with their own account (so we can see who changed what) |
| Login | Password + TOTP two-factor authentication per account. No guest/read-only access |
| Hosting | x86 home server running Docker, on a subdomain behind the existing Nginx reverse proxy on our home domain (next to Home Assistant) |
| UI language | English only for now |
| Lists | Many free-form lists (weekly shopping, IKEA, a trip), written like Markdown with checkboxes; important ones pinned for quick access |
| Attachments | Photos inline in text; other files (PDFs etc.) as plain downloadable attachments, no in-app rendering. No OCR |
| Frontend | React + TSX, built with Vite, using TanStack Start |
| Backend | Node, with a stable, performant framework with a good bug/CVE record |
| Sync | CRDT-based for offline editing and simultaneous editing |
| License | AGPL-3.0-or-later |
| Code | In the GitHub repo; we may contribute ourselves |

**Goals**

- Fast, pleasant editing on iPhone and Android, installed as a PWA.
- Works offline: read and edit anything opened before, sync when back online, never lose an edit.
- Real-time editing by both of us at once (adding to the shopping list while the other is in the store).
- Good search across all pages, including Swedish words in the content.
- Easy to self-host: one container, one data folder, simple backups.

**Non-goals (for now)**

- Notion-style "databases" (tables, views, formulas).
- Multiple households, public sign-up, guest access.
- Native App Store apps, OCR, PDF rendering, Swedish UI.

---

## 2. Architecture overview

```
 Phone / desktop (PWA)                                 Home server
 ┌──────────────────────────────┐                      ┌─────────────────────────────────────┐
 │ TanStack Start (SPA mode)    │                      │ Nginx (existing, TLS, home domain)  │
 │ React + TipTap editor        │                      │   notes.<home-domain>               │
 │        │                     │                      │        │                            │
 │   Yjs documents (in memory)  │  WebSocket (Yjs)     │ Docker: cnotes                      │
 │        │                     │ ◄──────────────────► │   Fastify (Node)                    │
 │   y-indexeddb (offline copy) │                      │    ├─ /sync   Hocuspocus (Yjs)      │
 │   Service worker (app shell, │  HTTPS (JSON API)    │    ├─ /api    auth, pages, files,   │
 │   cached images)             │ ◄──────────────────► │    │          search                │
 └──────────────────────────────┘                      │    └─ /       static web app        │
                                                       │   SQLite (docs, users, search)      │
                                                       │   /data/files (attachments)         │
                                                       └─────────────────────────────────────┘
```

Key ideas:

- **Every page is a CRDT document.** The client edits a local copy (kept in IndexedDB), and changes merge automatically with the other person's, whether live or after days offline. No conflict dialogs.
- **The server is a sync peer and the durable store.** It holds the authoritative copy of every document, checks the session before syncing, and builds the search index from page contents.
- **Everything else is a small JSON API**: login, uploads, search, settings.
- **One container**, one port, behind the existing Nginx.

---

## 3. CRDT choice: Yjs vs Automerge (vs Loro)

| | **Yjs** | **Automerge 2/3** | **Loro** |
|---|---|---|---|
| Maturity | Very mature, widely used in production editors | Mature core (Rust/WASM) | Newest, smaller ecosystem |
| Rich text editor bindings | First-class: `y-prosemirror`, TipTap Collaboration extension, cursors | `automerge-prosemirror`, younger | Younger |
| Offline storage | `y-indexeddb` | `automerge-repo` IndexedDB adapter | DIY / community |
| Sync server | Hocuspocus (MIT): auth and persistence hooks | `automerge-repo-sync-server` | DIY |
| Bundle size | Small (pure JS) | Larger (WASM) | WASM |
| History | Snapshots | Full history built in | Full history built in |
| License | MIT | MIT | MIT |

**Recommendation: Yjs**, with TipTap (ProseMirror) as the editor and Hocuspocus as the sync server. It is the most proven path for collaborative rich text with offline support in a browser, the lightest on phones, and Hocuspocus gives us auth and persistence hooks out of the box. Automerge would win if full version history were a core feature; for us, periodic snapshots are enough.

All three are MIT and compatible with AGPL-3.0.

---

## 4. Stack

### 4.1 Frontend

| Part | Choice | Notes |
|---|---|---|
| Language | TypeScript, React with `.tsx` | |
| Framework | **TanStack Start** (React), built with **Vite** | Used in **SPA mode**: the app is built to static files with a prerendered shell. See 4.3 for why |
| Routing / data | TanStack Router (file-based, type-safe), TanStack Query for API calls | Both come naturally with Start |
| Editor | TipTap (open-source extensions only) + Collaboration + CollaborationCursor | Markdown typing shortcuts, task lists, images, slash menu. Avoid TipTap's paid Pro extensions |
| Offline | `y-indexeddb` for documents; small IndexedDB store for page list and cached search | |
| PWA | Workbox (`workbox-build` after the Vite build, `workbox-window` in the app) | App shell caching, "new version" prompt, manifest. Generated after TanStack Start prerenders the shell, so the shell is precached |
| Styling | Tailwind CSS + Radix UI primitives | Accessible, mobile-friendly |
| Strings | English, kept in one place | Makes adding Swedish later cheap, without an i18n framework now |

### 4.2 Backend

**Recommendation: Fastify** (Node 22/24 LTS).

| | Fastify | Hono | Express |
|---|---|---|---|
| Maturity | Since 2016, OpenJS Foundation, used widely in production | Since 2021, fast-growing | Oldest, huge ecosystem |
| Performance on Node | Among the fastest | Fast (best on edge runtimes) | Slowest of the three |
| Security record | Few CVEs, mostly in optional plugins, patched quickly; documented LTS and security policy | Few CVEs but younger, fewer years of track record | Historically more CVEs, mostly via its dependency tree |
| Dependencies | Small, curated | Near zero | Larger tree |
| Built-in validation | JSON Schema validation and serialization on every route | Via add-ons | Via add-ons |

Fastify gives the best balance of speed, stability and a long, quiet security history, plus request validation built in, which removes a whole class of bugs. Plugins we would use are the official ones only: `@fastify/cookie`, `@fastify/static`, `@fastify/multipart`, `@fastify/rate-limit`, `@fastify/helmet`. Hocuspocus attaches to the same server on a `/sync` WebSocket route.

Other server pieces:

| Part | Choice |
|---|---|
| Database | SQLite (`better-sqlite3`) in WAL mode, with plain SQL migrations (`apps/server/src/db.ts`); small enough that an ORM adds more than it saves |
| Search | SQLite FTS5 |
| Passwords | Argon2id (`@node-rs/argon2`) |
| 2FA | TOTP (RFC 6238, works with any authenticator app) + one-time recovery codes |
| Images | `sharp` for resizing, thumbnails and stripping EXIF location data |
| Validation | JSON Schema via TypeBox, shared types with the frontend |

### 4.3 How TanStack Start fits with a separate backend

TanStack Start can also run server code itself (SSR and "server functions"). We recommend **not** using that for cnotes, and running Start in SPA mode with Fastify as the only backend:

- **Offline first:** the app must open with no network. A static app shell cached by the service worker does that reliably; server-rendered pages do not help offline and complicate caching.
- **Stability:** Start's server runtime is young and changes quickly. Keeping all server logic in Fastify means framework churn only affects the UI build, and the security-sensitive part (auth, files) sits on a mature, stable framework.
- **One server, one port:** Fastify serves the built app, the API and the WebSocket.
- We still get Start's file routing, type-safe links, code splitting and Vite dev experience. If we later want SSR for something, Start makes that possible without rewriting.

### 4.4 Repo layout and tooling

```
apps/web        TanStack Start app (React, TSX, Vite)
apps/server     Fastify + Hocuspocus
packages/shared Shared types, schemas, document schema version, editor extensions list
docs/           This plan, deployment notes
```

pnpm workspaces, TypeScript strict, ESLint + Prettier, Vitest (unit), Playwright (end-to-end, including offline editing and two-browser sync tests), GitHub Actions (lint, typecheck, test, build and publish Docker image to GHCR), Renovate or Dependabot for dependency updates.

---

## 5. Data model

### 5.1 CRDT documents (Yjs)

- **Workspace doc** (one): the page tree and pins, so navigation works offline.
  - `pages: Y.Map<pageId, { title, icon, parentId, order, archived, createdBy, updatedAt }>`
  - `pinned: Y.Array<pageId>` (shared pins, e.g. "Weekly shopping")
  - Moves change `parentId`/`order` (fractional index strings). The client repairs cycles if we both move pages into each other offline.
- **Page doc** (one per page):
  - `content: Y.XmlFragment`, owned by TipTap.
  - `meta: Y.Map` (tags, schema version).

**Lists are ordinary pages.** There is no special list type: a shopping list is a page with checkboxes, written in Markdown style (`- [ ] milk`, `## IKEA`, bold, links). That keeps lists free-form while still giving:

- a "Clear checked items" action on any page with checkboxes, and a count of unchecked items shown in the page list;
- pinning, so "Weekly shopping" is one tap from the home screen;
- templates later (e.g. "Packing list" to copy for each trip).

### 5.2 Markdown

- **Typing:** Markdown shortcuts as you type (`#`, `-`, `[ ]`, `**`, `>`, ``` ` ```), handled by TipTap.
- **Paste:** pasting Markdown converts to formatted content.
- **Export:** every page and the whole workspace can be exported as Markdown files (+ attachments), so the data is never locked in.
- Content is stored as Yjs, not as Markdown files, because that is what makes merging offline edits safe.

### 5.3 Server tables (SQLite)

```
users          (id, username, display_name, password_hash, totp_secret_enc, created_at)
recovery_codes (user_id, code_hash, used_at)
sessions       (id_hash, user_id, device_name, created_at, last_seen_at, expires_at)
documents      (id, kind[workspace|page], state BLOB, updated_at)   -- compacted Yjs state
doc_updates    (doc_id, seq, update BLOB, user_id, created_at)      -- recent updates, compacted periodically
snapshots      (doc_id, created_at, snapshot BLOB)                  -- "restore earlier version"
pages          (id, title, parent_id, archived, updated_at, updated_by) -- projection of the workspace doc
attachments    (id, page_id, sha256, filename, mime, size, uploaded_by, created_at)
search_fts     FTS5(page_id, title, body)
```

Yjs documents are the source of truth. `pages` and `search_fts` are projections rebuilt when documents change, so they can always be regenerated. Storing `user_id` on updates gives "last edited by" and lets history show who changed what.

### 5.4 Attachments

- **Photos inline:** pick or take a photo in the editor; it uploads over HTTP and an image node referencing the attachment is inserted in the text. The server stores the original plus resized versions and strips GPS location data. Images are cached by the service worker once viewed, so they show offline.
- **Other files (PDFs etc.):** uploaded the same way and shown as a file chip (name, size) that downloads or opens in the phone's own viewer. No in-app rendering.
- Uploads taken offline are queued in IndexedDB and sent when back online.
- Files live content-addressed on disk (`/data/files/ab/cd/<sha256>`), outside the CRDT documents so pages stay small.

---

## 6. Search

- **Server search:** SQLite FTS5 over page titles and text.
  - `trigram` tokenizer so substrings match, which matters for Swedish compound words in our content ("maskin" finds "diskmaskin").
  - Matches with and without å/ä/ö, so typing on an English keyboard still works.
  - Results show title, breadcrumb and highlighted snippet. Attachment file names are searchable too.
- **Offline search:** a small MiniSearch index on the device over cached pages, used automatically when offline (phase 2).
- **Quick find:** the home screen shows pinned pages and recently edited pages, so the shopping list is found without searching.

---

## 7. Authentication

Two accounts, each with password + TOTP.

- **Setup:** first visit to a fresh install creates the first account (protected by a one-time setup token printed in the server log). That account can create the second one. No public sign-up.
- **Passwords:** Argon2id hashes, minimum length, checked against a small list of common passwords.
- **2FA:** TOTP required for both accounts, enrolled with a QR code in any authenticator app, with 10 one-time recovery codes. TOTP secrets are encrypted at rest with a key from the environment.
- **Sessions:** after login with password + code, each device gets a long-lived session (e.g. 90 days, sliding) in an httpOnly, Secure, SameSite=Strict cookie, so the phone app doesn't ask every day. Sessions are listed in settings and can be revoked (lost phone).
- **Protection:** rate limiting and lockout backoff on login and TOTP, CSRF protection via SameSite + origin check, security headers via helmet.
- **WebSocket:** Hocuspocus `onAuthenticate` checks the session cookie before any document syncs.
- **Later, optional:** passkeys (Face ID / fingerprint) as an alternative to password + TOTP.

Two accounts also give "last edited by" on pages and authorship in history.

---

## 8. Mobile-first PWA, and iOS limits

Both phones install cnotes from the browser to the home screen and run it full-screen like an app.

| Topic | Android (Chrome) | iPhone | What we do |
|---|---|---|---|
| Install | Install prompt | Manual: Share → "Add to Home Screen" | One-time install hint on iOS |
| Offline storage | Persistent | Can be evicted under storage pressure (home-screen apps are exempt from Safari's 7-day rule) | Request `navigator.storage.persist()`; server is the source of truth, so eviction only risks *unsynced* edits; clear "not synced yet" indicator |
| Background sync | Supported | Not supported: sync only while the app is open | Sync on open, on resume and on every change |
| Share into cnotes from other apps | Web Share Target works | Not supported | Android: share links/photos to a page (phase 3) |
| Push notifications | Supported | Supported for home-screen apps (iOS 16.4+) | Not planned for MVP |
| Camera / photos | Supported | Supported | Inline photos from camera or library |
| Storage isolation | | Home-screen app has separate storage from Safari | Log in once inside the installed app |
| HTTPS | Required | Required | Provided by our Nginx + home-domain certificate |

Design implications: bottom navigation (Home with pins, Search, Pages, New), large touch targets, editor toolbar above the keyboard, fast cold start.

---

## 9. Self-hosting and deployment

- **One Docker image** (amd64; arm64 can be added later) with the Node server and the built web app. `docker compose up -d`, one volume `/data` (SQLite + files), one port (e.g. 3000) on localhost or the internal network.
- **Behind the existing Nginx** on a subdomain, e.g. `notes.<home-domain>`. Nginx handles TLS. The server needs WebSocket upgrade on `/sync` and a larger body size for uploads:

```nginx
server {
    server_name notes.example.se;
    # existing TLS config (same as Home Assistant)

    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /sync {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 1h;
    }
}
```

- Fastify is configured with `trustProxy` for the Nginx address, so rate limiting and logs see real client IPs.
- **Resources:** expected well under 256 MB RAM.
- **Backups:** nightly SQLite online backup + files into `/data/backups`, with a documented recipe to copy them off the server (restic/rclone). A restore test is part of the docs.
- **Updates:** versioned images on GHCR; database migrations run on start; the PWA shows "new version available, reload".

---

## 10. License: AGPL-3.0-or-later

- `LICENSE` (AGPL-3.0) is in the repo; the README and the `package.json` files state AGPL-3.0-or-later. Source files have no per-file license headers.
- Planned dependencies (Yjs, Hocuspocus, TipTap open-source, React, TanStack, Fastify, SQLite, sharp) are MIT/BSD/Apache-2.0/public domain and compatible. Avoid TipTap Pro and other proprietary add-ons.
- AGPL section 13: anyone running a modified cnotes for other users over a network must offer them the source. An "About" screen links to the repo (configurable for forks).
- Contributions: DCO sign-off rather than a CLA.

---

## 11. Roadmap

### Phase 0: Foundations
- pnpm monorepo: TanStack Start app (SPA mode), Fastify server, shared package.
- Lint, format, typecheck, Vitest, Playwright, GitHub Actions CI, Dependabot/Renovate.
- Dockerfile + compose, `/data` layout, health check, Nginx example.

### Phase 1: MVP (we can use it daily)
- First-run setup, two accounts, password + TOTP, recovery codes, device sessions.
- Page tree: create, rename, nest, move, archive.
- Editor: TipTap + Yjs with Markdown shortcuts, headings, lists, checkboxes, links, code, quotes.
- Live editing with both cursors; offline editing with automatic sync; sync status indicator.
- Lists: "Clear checked items", unchecked counts, pinned pages on the home screen.
- Inline photos (camera or library) and downloadable file attachments, cached for offline.
- Server search with Swedish-friendly matching.
- Installable PWA with offline app shell.
- Nightly backups and Markdown export.

### Phase 2: Comfort
- Page history with "last edited by", snapshots and restore; trash with restore.
- Templates (packing list, recipe, appliance), duplicate page.
- Offline search on the device.
- Tags, recent pages, backlinks.
- Markdown import (single files or a folder).

### Phase 3: Nice to have
- Android share target (share a link or photo into a page).
- Passkeys as an alternative login.
- Swedish UI.
- Web push for changes to pinned lists.
- Simple tables (e.g. warranty tracker with expiry dates).

---

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| iOS evicts offline data | Persisted storage request, server is source of truth, visible unsynced indicator |
| TanStack Start changes quickly | SPA mode only, no server functions; all server logic in Fastify; pinned versions with Renovate |
| Yjs documents grow over time | Periodic server-side compaction; explicit snapshots for history |
| Document schema changes (new editor features) | Schema version in each doc, migrations on load, tests |
| Page tree conflicts from offline moves | Deterministic cycle repair on client and server |
| Losing data on the home server | Nightly backups, off-site recipe, restore test, Markdown export |
| Exposed to the internet via home domain | 2FA, rate limiting, minimal dependencies, security headers, automated dependency updates; optionally restrict by IP in Nginx |

---

## 13. Answered questions

- Subdomain (`notes.<home-domain>`) is fine.
- No import needed for now.
- The home server is x86 (amd64) and runs Docker.
- No other Notion features needed for now.

No open questions remain; next step is Phase 0.
