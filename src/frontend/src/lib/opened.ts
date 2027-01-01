import { useEffect, useSyncExternalStore } from "react"
import type { PageMeta } from "@cnotes/shared"

// When you last opened each page. Kept per device and account, and not synced, so that nobody
// else sees what you read.
interface Opened {
  /** When this device started keeping track. Older changes don't count as news. */
  since: number
  /** Page id -> time. */
  pages: Readonly<Record<string, number>>
}

const key = (userId: string) => `cnotes:opened:${userId}`
const cache = new Map<string, Opened>()
const listeners = new Set<() => void>()

function read(userId: string): Opened | null {
  try {
    const value = JSON.parse(localStorage.getItem(key(userId)) ?? "null") as Opened | null
    return value && typeof value.since === "number" && typeof value.pages === "object"
      ? { since: value.since, pages: value.pages ?? {} }
      : null
  } catch {
    return null
  }
}

function save(userId: string, value: Opened) {
  cache.set(userId, value)
  try {
    localStorage.setItem(key(userId), JSON.stringify(value))
  } catch {
    // Storage full or blocked: still works until the app is closed.
  }
}

function get(userId: string): Opened {
  let value = cache.get(userId)
  if (!value) {
    value = read(userId) ?? { since: Date.now(), pages: {} }
    save(userId, value)
  }
  return value
}

function markOpened(userId: string, page: Pick<PageMeta, "id" | "updatedAt">) {
  // Another tab may have saved since this one last read.
  const { since, pages } = read(userId) ?? get(userId)
  // The change you're looking at may come from a device whose clock is ahead of this one.
  const time = Math.max(Date.now(), page.updatedAt)
  save(userId, { since, pages: { ...pages, [page.id]: time } })
  listeners.forEach((l) => l())
}

/** Remembers the page as opened, including changes that arrive while you're looking at it. */
export function useMarkOpened(userId: string, { id, updatedAt }: PageMeta) {
  useEffect(() => {
    const mark = () => {
      if (document.visibilityState === "visible") markOpened(userId, { id, updatedAt })
    }
    mark()
    document.addEventListener("visibilitychange", mark)
    return () => document.removeEventListener("visibilitychange", mark)
  }, [userId, id, updatedAt])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useOpened(userId: string): Opened {
  return useSyncExternalStore(subscribe, () => get(userId))
}

/** True if someone else changed the page after you last opened it. */
export function isNews(page: PageMeta, userId: string, opened: Opened): boolean {
  return (
    page.updatedBy !== "" &&
    page.updatedBy !== userId &&
    page.updatedAt > (opened.pages[page.id] ?? opened.since)
  )
}
