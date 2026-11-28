// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import { useSyncStatus } from '../lib/workspace'

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

export function SyncIndicator() {
  const { connection, unsynced } = useSyncStatus()
  const online = useOnline()
  const connected = online && connection === 'connected'
  const [label, color] = !connected
    ? [unsynced > 0 ? 'Offline · saved on this device' : 'Offline', 'bg-stone-400']
    : unsynced > 0
      ? ['Saving…', 'bg-amber-500']
      : ['Synced', 'bg-emerald-500']
  return (
    <span
      data-testid="sync-status"
      data-state={connected ? (unsynced ? 'saving' : 'synced') : 'offline'}
      className="flex items-center gap-1.5 text-xs text-stone-500"
    >
      <span className={`h-2 w-2 rounded-full ${color}`} aria-hidden />
      {label}
    </span>
  )
}
