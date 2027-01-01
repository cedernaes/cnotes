// Owns the Yjs documents on this device: one WebSocket to the server shared
// by all documents, and an IndexedDB copy of each document for offline use.
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider"
import { WORKSPACE_DOC } from "@cnotes/shared"
import { IndexeddbPersistence } from "y-indexeddb"
import * as Y from "yjs"

export interface DocHandle {
  name: string
  doc: Y.Doc
  provider: HocuspocusProvider
  persistence: IndexeddbPersistence
  /** Resolves once the local IndexedDB copy has been loaded. */
  localReady: Promise<void>
}

export interface SyncStatus {
  connection: "connecting" | "connected" | "disconnected"
  /** Local changes not yet confirmed by the server. */
  unsynced: number
}

const DB_PREFIX = "cnotes:"

class SyncManager {
  private socket: HocuspocusProviderWebsocket | null = null
  private handles = new Map<string, { handle: DocHandle; refs: number }>()
  private listeners = new Set<() => void>()
  /** Documents whose local copy goes away once they are closed. */
  private forgotten = new Set<string>()
  private status: SyncStatus = { connection: "connecting", unsynced: 0 }
  onSessionEnded: (() => void) | null = null

  private ensureSocket(): HocuspocusProviderWebsocket {
    if (!this.socket) {
      const url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/sync`
      this.socket = new HocuspocusProviderWebsocket({
        url,
        // Reconnect quickly when the network comes back, back off when it doesn't.
        delay: 1000,
        factor: 1.5,
        maxDelay: 15000,
        onStatus: ({ status }) =>
          this.setStatus({ connection: status as SyncStatus["connection"] }),
        onClose: ({ event }) => {
          if (event?.code === 4401) this.onSessionEnded?.()
        },
      })
      window.addEventListener("online", () => void this.socket?.connect())
    }
    return this.socket
  }

  /**
   * Gets (and keeps open) a document. Call release() when done. With `localOnly`, a document that
   * isn't open yet stays on this device until publish(), and is deleted if that never happens.
   */
  retain(name: string, { localOnly = false } = {}): DocHandle {
    const existing = this.handles.get(name)
    if (existing) {
      existing.refs++
      if (!localOnly) this.publish(name)
      return existing.handle
    }
    const doc = new Y.Doc()
    const persistence = new IndexeddbPersistence(DB_PREFIX + name, doc)
    const provider = new HocuspocusProvider({
      name,
      document: doc,
      websocketProvider: this.ensureSocket(),
      onUnsyncedChanges: () => this.recount(),
      onSynced: () => this.recount(),
    })
    if (!localOnly) provider.attach()
    const localReady = new Promise<void>((resolve) => {
      if (persistence.synced) resolve()
      else persistence.once("synced", () => resolve())
    })
    const handle: DocHandle = { name, doc, provider, persistence, localReady }
    this.handles.set(name, { handle, refs: 1 })
    return handle
  }

  /** Starts syncing a document opened with `localOnly`. */
  publish(name: string) {
    this.handles.get(name)?.handle.provider.attach()
  }

  /** Deletes the local copy of a document that no longer exists. If it's open, once it's closed. */
  forget(name: string) {
    if (this.handles.has(name)) this.forgotten.add(name)
    else indexedDB.deleteDatabase(DB_PREFIX + name)
  }

  release(name: string) {
    const entry = this.handles.get(name)
    if (!entry) return
    entry.refs--
    if (entry.refs > 0 || name === WORKSPACE_DOC) return
    // Keep the document a little longer in case the user comes right back,
    // and so pending changes reach the server.
    setTimeout(() => {
      const e = this.handles.get(name)
      if (!e || e.refs > 0) return
      const { provider, persistence } = e.handle
      const published = provider.isAttached
      const keep = published && !this.forgotten.has(name)
      if (keep && provider.hasUnsyncedChanges) return this.release(name)
      provider.destroy()
      void (keep ? persistence.destroy() : persistence.clearData())
      e.handle.doc.destroy()
      this.handles.delete(name)
      this.forgotten.delete(name)
      this.recount()
    }, 10_000)
  }

  hasUnsyncedChanges(): boolean {
    return [...this.handles.values()].some(
      ({ handle: { provider } }) => provider.isAttached && provider.hasUnsyncedChanges,
    )
  }

  /** Reconnect after signing in (the socket authenticates with the new cookie). */
  reconnect() {
    if (!this.socket) return
    this.socket.disconnect()
    void this.socket.connect()
  }

  /** Signs this device out: closes everything and deletes the local copies. */
  async reset() {
    for (const { handle } of this.handles.values()) {
      handle.provider.destroy()
      await handle.persistence.clearData().catch(() => undefined)
      handle.doc.destroy()
    }
    this.handles.clear()
    this.forgotten.clear()
    this.socket?.destroy()
    this.socket = null
    // Also remove copies of pages that are not open right now.
    const dbs = (await indexedDB.databases?.()) ?? []
    await Promise.all(
      dbs
        .filter((d) => d.name?.startsWith(DB_PREFIX))
        .map(
          (d) =>
            new Promise<void>((resolve) => {
              const req = indexedDB.deleteDatabase(d.name!)
              req.onsuccess = req.onerror = req.onblocked = () => resolve()
            }),
        ),
    )
    this.setStatus({ connection: "connecting", unsynced: 0 })
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getStatus = () => this.status

  private recount() {
    let unsynced = 0
    for (const { handle } of this.handles.values())
      if (handle.provider.isAttached) unsynced += handle.provider.unsyncedChanges
    this.setStatus({ unsynced })
  }

  private setStatus(patch: Partial<SyncStatus>) {
    const next = { ...this.status, ...patch }
    if (next.connection === this.status.connection && next.unsynced === this.status.unsynced) return
    this.status = next
    this.listeners.forEach((l) => l())
  }
}

export const sync = new SyncManager()
