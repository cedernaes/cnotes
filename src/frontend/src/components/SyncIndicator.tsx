import { useEffect, useState } from "react"
import { useSyncStatus } from "../lib/workspace"

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener("online", on)
    window.addEventListener("offline", off)
    return () => {
      window.removeEventListener("online", on)
      window.removeEventListener("offline", off)
    }
  }, [])
  return online
}

export function SyncIndicator() {
  const { connection, unsynced } = useSyncStatus()
  const online = useOnline()
  const connected = online && connection === "connected"
  const [label, color] = !connected
    ? [unsynced > 0 ? "Offline · saved on this device" : "Offline", "bg-muted"]
    : unsynced > 0
      ? ["Saving…", "bg-muted"]
      : ["Synced", "bg-accent"]
  return (
    <span
      data-testid="sync-status"
      data-state={connected ? (unsynced ? "saving" : "synced") : "offline"}
      className="flex items-center gap-1.5 text-xs text-muted"
    >
      <span className={`h-2 w-2 rounded-full ${color}`} aria-hidden />
      {label}
    </span>
  )
}
