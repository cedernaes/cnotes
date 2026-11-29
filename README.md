# `cnotes` (pronounced _snotes_)

A self-hosted notes and lists app adapted for households. Several people can edit the same pages at once, and it keeps working offline.

- Nested pages with a rich-text editor (Markdown)
- Offline edits merge when the device reconnects.
- Pinned lists (shopping, packing) stay downloaded for use without signal.
- Inline photos (location data removed) and file attachments.
- Installs to the home screen as a web app (PWA) on iPhone and Android.
- Password and two-factor sign-in.
- Daily backups and Markdown export.

**Not a fit if you need:**
- Public sign-up
- Sharing info with guest accounts
- Separate workspaces for different users

## License

Licensed under AGPL-3.0-or-later. See [LICENSE](LICENSE).

## Development

Requires Node 26 and pnpm (`npm install -g corepack && corepack enable`).

```sh
pnpm install
pnpm dev   # http://localhost:5173
```

Dev mode skips the setup token and two-factor. Data is stored in `src/backend/data/`.

Checks and builds: [docs/development.md](docs/development.md). Running it on a server: [docs/deployment.md](docs/deployment.md).
