// SPDX-License-Identifier: AGPL-3.0-or-later
import type { HealthResponse } from '@cnotes/shared'
import { useEffect, useState } from 'react'

type Status = { state: 'checking' } | { state: 'online'; version: string } | { state: 'offline' }

export function ServerStatus() {
  const [status, setStatus] = useState<Status>({ state: 'checking' })

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/health', { signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<HealthResponse>) : Promise.reject(res)))
      .then((body) => setStatus({ state: 'online', version: body.version }))
      .catch(() => {
        if (!controller.signal.aborted) setStatus({ state: 'offline' })
      })
    return () => controller.abort()
  }, [])

  const text =
    status.state === 'checking'
      ? 'Checking server…'
      : status.state === 'online'
        ? `Server online (v${status.version})`
        : 'Offline'

  return (
    <p data-testid="server-status" className="text-xs text-stone-500">
      {text}
    </p>
  )
}
