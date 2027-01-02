import {
  buildTree,
  compareSiblings,
  isSelfOrDescendant,
  listPages,
  listPinned,
  pageDocName,
  pagesMap,
  pinnedMap,
  readPage,
  WORKSPACE_DOC,
  type PageMeta,
  type RecipeProgress,
  type TreeNode,
} from "@cnotes/shared"
import { generateKeyBetween } from "fractional-indexing"
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import * as Y from "yjs"
import { orderBefore } from "./pageOrder"
import { sync, type DocHandle } from "./sync"

let workspace: DocHandle | null = null
/** Goes up with every change to the workspace document. */
let version = 0

/** The workspace document (page tree, titles, pins). Kept open while the app runs. */
export function getWorkspace(): DocHandle {
  if (!workspace) {
    workspace = sync.retain(WORKSPACE_DOC)
    workspace.doc.on("update", () => version++)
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
  const subscribe = useCallback(
    (onChange: () => void) => {
      doc.on("update", onChange)
      return () => doc.off("update", onChange)
    },
    [doc],
  )
  // Also notices a change made between rendering and subscribing, such as the last count from the
  // page you are leaving.
  const current = useSyncExternalStore(subscribe, () => version)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => read(doc), [doc, current])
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
  page: Pick<PageMeta, "type" | "title" | "icon" | "parentId" | "openTasks">,
) {
  const { doc } = getWorkspace()
  const now = Date.now()
  doc.transact(() => {
    const e = new Y.Map<unknown>()
    pagesMap(doc).set(id, e)
    e.set("type", page.type)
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
  patch: Partial<Pick<PageMeta, "type" | "title" | "icon" | "emoji" | "archived" | "openTasks">>,
) {
  const { doc } = getWorkspace()
  const e = entry(doc, id)
  if (!e) return
  doc.transact(() => {
    for (const [k, v] of Object.entries(patch)) if (e.get(k) !== v) e.set(k, v)
    // The server notes the time. Clearing it makes a page archived anew start over.
    if (patch.archived !== undefined) e.delete("archivedAt")
    if (
      patch.type !== undefined ||
      patch.title !== undefined ||
      patch.icon !== undefined ||
      patch.archived !== undefined
    ) {
      e.set("updatedAt", Date.now())
      e.set("updatedBy", userId)
    }
  })
}

/** Notes how far along a recipe is, for Home. It's no edit of the page. */
export function setRecipeProgress(id: string, progress: RecipeProgress) {
  const { doc } = getWorkspace()
  const e = entry(doc, id)
  if (!e) return
  const old = readPage(id, e).progress
  const keys = ["steps", "stepsDone", "ingredients", "ingredientsDone"] as const
  if (keys.every((k) => (old?.[k] ?? 0) === progress[k])) return
  // One value, so that it's never half of one device's count and half of another's.
  e.set("progress", { ...progress, at: Date.now() })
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

/** The pages shown below a page, or at the top level, in order. */
function shownBelow(pages: PageMeta[], parentId: string | null): PageMeta[] {
  const find = (nodes: TreeNode[]): TreeNode[] | undefined => {
    for (const n of nodes) {
      const found = n.page.id === parentId ? n.children : find(n.children)
      if (found) return found
    }
  }
  const tree = buildTree(pages)
  return ((parentId === null ? tree : find(tree)) ?? []).map((n) => n.page)
}

/** Moves a page, with its subpages, to right before `beforeId`, or last below the new parent. */
export function movePage(
  id: string,
  parentId: string | null,
  userId: string,
  beforeId: string | null = null,
) {
  const { doc } = getWorkspace()
  const e = entry(doc, id)
  const pages = listPages(doc)
  if (!e || (parentId && isSelfOrDescendant(pages, id, parentId))) return
  doc.transact(() => {
    for (const [pageId, order] of orderBefore(id, shownBelow(pages, parentId), beforeId)) {
      entry(doc, pageId)?.set("order", order)
    }
    // Changing only the order is no edit of the page.
    if ((e.get("parentId") ?? null) === parentId) return
    e.set("parentId", parentId)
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
