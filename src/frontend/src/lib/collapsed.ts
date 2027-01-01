import { useSyncExternalStore } from "react"

// Which pages are folded in the page tree. Kept per device, not synced.
const KEY = "cnotes:collapsed-pages"

function load(): ReadonlySet<string> {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [])
  } catch {
    return new Set()
  }
}

let collapsed: ReadonlySet<string> | null = null
const listeners = new Set<() => void>()

function get(): ReadonlySet<string> {
  return (collapsed ??= load())
}

/** Folds or unfolds pages in the tree. */
export function setCollapsed(ids: string[], value: boolean) {
  const next = new Set(get())
  for (const id of ids) {
    if (value) next.add(id)
    else next.delete(id)
  }
  if (next.size === get().size) return
  collapsed = next
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]))
  } catch {
    // Storage full or blocked: still works until the app is closed.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useCollapsed(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, get)
}
