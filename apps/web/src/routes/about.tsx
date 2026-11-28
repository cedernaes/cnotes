// SPDX-License-Identifier: AGPL-3.0-or-later
import { APP_NAME, DEFAULT_SOURCE_URL } from '@cnotes/shared'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/about')({
  component: About,
})

function About() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">About {APP_NAME}</h1>
      <p>A self-hosted app for household notes and lists.</p>
      <p>
        {APP_NAME} is free software, licensed under the GNU Affero General Public License v3.0 or
        later.{' '}
        <a className="underline" href={DEFAULT_SOURCE_URL} rel="noreferrer" target="_blank">
          Source code
        </a>
      </p>
    </div>
  )
}
