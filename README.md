# `cnotes` (pronounced _snotes_)

Licensed under AGPL-3.0-or-later. See [LICENSE](LICENSE).

## Development

Requires Node 22 and pnpm (`corepack enable`).

```sh
pnpm install
pnpm dev   # http://localhost:5173
```

Dev mode skips the setup token and two-factor. Data is stored in `apps/server/data/`.

Checks, builds and production: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
