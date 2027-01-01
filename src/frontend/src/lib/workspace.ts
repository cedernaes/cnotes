import {
  compareSiblings,
  listPages,
  listPinned,
  pageDocName,
  pagesMap,
  pinnedMap,
  WORKSPACE_DOC,
  type PageMeta,
} from "@cnotes/shared"
import { generateKeyBetween } from "fractional-indexing"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import * as Y from "yjs"
import { sync, type DocHandle } from "./sync"

let workspace: DocHandle | null = null

/** The workspace document (page tree, titles, pins). Kept open while the app runs. */
export function getWorkspace(): DocHandle {
  if (!workspace) {
    workspace = sync.retain(WORKSPACE_DOC)
    // Pages deleted permanently go away from this device too.
    pagesMap(workspace.doc).observe((event) => {
      event.changes.keys.forEach(({ action }, id) => {
        if (action === "delete") sync.forget(pageDocName(id))
      })
    })
  }
  return workspace
}

export function resetWorkspace() {
  workspace = null
}

/** Re-renders when the workspace document changes; returns a derived value. */
function useWorkspaceValue<T>(read: (doc: Y.Doc) => T): T {
  const { doc } = getWorkspace()
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1)
    doc.on("update", bump)
    return () => doc.off("update", bump)
  }, [doc])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => read(doc), [doc, version])
}

export function usePages(): PageMeta[] {
  return useWorkspaceValue(listPages)
}

export function usePinned(): string[] {
  return useWorkspaceValue(listPinned)
}

/** True once the workspace has loaded from this device or from the server. */
export function useWorkspaceReady(): boolean {
  const { localReady, provider } = getWorkspace()
  const [ready, setReady] = useState(provider.isSynced)
  useEffect(() => {
    let alive = true
    void localReady.then(() => alive && setReady(true))
    const onSynced = () => setReady(true)
    provider.on("synced", onSynced)
    return () => {
      alive = false
      provider.off("synced", onSynced)
    }
  }, [localReady, provider])
  return ready
}

function entry(doc: Y.Doc, id: string): Y.Map<unknown> | undefined {
  return pagesMap(doc).get(id)
}

function lastSiblingOrder(doc: Y.Doc, parentId: string | null): string | null {
  const siblings = listPages(doc)
    .filter((p) => p.parentId === parentId)
    .sort(compareSiblings)
  return siblings.at(-1)?.order ?? null
}

/** Adds a page to the workspace. Until then, a new page exists only on its own screen. */
export function createPage(
  id: string,
  userId: string,
  page: Pick<PageMeta, "title" | "icon" | "parentId" | "openTasks">,
) {
  const { doc } = getWorkspace()
  const now = Date.now()
  doc.transact(() => {
    const e = new Y.Map<unknown>()
    pagesMap(doc).set(id, e)
    e.set("title", page.title)
    e.set("icon", page.icon)
    e.set("parentId", page.parentId)
    e.set("order", generateKeyBetween(lastSiblingOrder(doc, page.parentId), null))
    e.set("archived", false)
    e.set("createdAt", now)
    e.set("createdBy", userId)
    e.set("updatedAt", now)
    e.set("updatedBy", userId)
    e.set("openTasks", page.openTasks)
  })
}

export function updatePage(
  id: string,
  userId: string,
  patch: Partial<Pick<PageMeta, "title" | "icon" | "emoji" | "archived" | "openTasks">>,
) {
  const { doc } = getWorkspace()
  const e = entry(doc, id)
  if (!e) return
  doc.transact(() => {
    for (const [k, v] of Object.entries(patch)) if (e.get(k) !== v) e.set(k, v)
    // The server notes the time. Clearing it makes a page archived anew start over.
    if (patch.archived !== undefined) e.delete("archivedAt")
    if (patch.title !== undefined || patch.icon !== undefined || patch.archived !== undefined) {
      e.set("updatedAt", Date.now())
      e.set("updatedBy", userId)
    }
  })
}

/** Marks a page as just edited (for "recent" and "last edited by"). Throttled by the caller. */
export function touchPage(id: string, userId: string) {
  const { doc } = getWorkspace()
  const e = entry(doc, id)
  if (!e) return
  doc.transact(() => {
    e.set("updatedAt", Date.now())
    e.set("updatedBy", userId)
  })
}

export function movePage(id: string, parentId: string | null, userId: string) {
  const { doc } = getWorkspace()
  const e = entry(doc, id)
  if (!e || id === parentId) return
  doc.transact(() => {
    e.set("parentId", parentId)
    e.set("order", generateKeyBetween(lastSiblingOrder(doc, parentId), null))
    e.set("updatedAt", Date.now())
    e.set("updatedBy", userId)
  })
}

export function setPinned(id: string, pinned: boolean) {
  const { doc } = getWorkspace()
  const map = pinnedMap(doc)
  if (!pinned) {
    map.delete(id)
    return
  }
  if (map.has(id)) return
  const last = listPinned(doc)
    .map((p) => map.get(p))
    .filter((o): o is string => !!o)
    .sort()
    .at(-1)
  map.set(id, generateKeyBetween(last ?? null, null))
}

export function useSyncStatus() {
  return useSyncExternalStore(sync.subscribe, sync.getStatus, sync.getStatus)
}
