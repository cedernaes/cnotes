// SPDX-License-Identifier: AGPL-3.0-or-later
import { APP_NAME } from '@cnotes/shared'
import { createFileRoute } from '@tanstack/react-router'
import { ServerStatus } from '../components/ServerStatus'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
      <section>
        <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-stone-500">Pinned</h2>
        <p className="text-stone-500">Nothing pinned yet.</p>
      </section>
      <ServerStatus />
    </div>
  )
}
