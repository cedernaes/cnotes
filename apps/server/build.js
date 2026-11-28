// SPDX-License-Identifier: AGPL-3.0-or-later
// Bundles the server (and the shared workspace package) into dist/index.js.
// Third-party dependencies stay external and are installed in the Docker image.
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
const external = Object.keys(pkg.dependencies).filter((name) => !name.startsWith('@cnotes/'))

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // Also externalize subpath imports such as '@sinclair/typebox/value'.
  external: external.flatMap((name) => [name, `${name}/*`]),
})
