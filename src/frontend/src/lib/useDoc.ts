import { useEffect, useReducer, useState } from "react"
import { sync, type DocHandle } from "./sync"

/**
 * Opens a document for as long as the component is mounted. While `localOnly`, it stays on this
 * device (see SyncManager.retain).
 */
export function useDoc(name: string, localOnly = false): DocHandle | null {
  const [openLocalOnly] = useState(localOnly)
  const [handle, setHandle] = useState<DocHandle | null>(null)
  useEffect(() => {
    // Opening a document is a side effect (IndexedDB + WebSocket) with a
    // matching release, so it belongs in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHandle(sync.retain(name, { localOnly: openLocalOnly }))
    return () => sync.release(name)
  }, [name, openLocalOnly])
  useEffect(() => {
    if (!localOnly) sync.publish(name)
  }, [name, localOnly])
  return handle?.name === name ? handle : null
}

/** Re-renders when the provider's synced state changes. */
export function useProviderSynced(handle: DocHandle | null): boolean {
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    if (!handle) return
    handle.provider.on("synced", rerender)
    return () => {
      handle.provider.off("synced", rerender)
    }
  }, [handle])
  return handle?.provider.isSynced ?? false
}
