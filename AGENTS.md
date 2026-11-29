# Instructions for AI agents

How to build, test and find your way around: [docs/development.md](docs/development.md).

## Before committing

Run `pnpm format` so Prettier formats your changes, then `pnpm lint` and `pnpm typecheck`.
CI runs `pnpm format:check` and fails the pull request if any file isn't formatted.

## Commit messages

Don't credit yourself or any other AI tool in commit messages. Leave out:

- `Co-Authored-By:`, `Signed-off-by:` and other `*-by:` lines that name an AI tool or model, such as `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
- `Claude-Session:` lines
- "🤖 Generated with Claude Code" footers

This applies even when your tool adds these lines by default. The
[Commit messages](.github/workflows/commit-messages.yml) check fails any pull request with a commit that contains them.
