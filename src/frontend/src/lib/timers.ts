import { useSyncExternalStore } from "react"
import { unlockAlarm } from "./alarm"
import { newId } from "./ids"

// Kitchen timers. Kept per device, not synced: the alarm should go off where you started it.
const KEY = "cnotes:timers"
/** A timer that ended this long ago, while the app was closed, is no longer of interest. */
const FORGET_AFTER = 12 * 3600_000

export interface Timer {
  id: string
  name: string
  /** The recipe it was started from. */
  pageId: string
  /** When it ends, or null while paused. */
  endsAt: number | null
  /** Time left when it was paused. */
  left: number
}

function isTimer(value: unknown): value is Timer {
  const t = value as Partial<Timer> | null
  return (
    typeof t?.id === "string" &&
    typeof t.name === "string" &&
    typeof t.pageId === "string" &&
    (t.endsAt === null || typeof t.endsAt === "number") &&
    typeof t.left === "number"
  )
}

function load(): readonly Timer[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]")
    if (!Array.isArray(value)) return []
    const oldest = Date.now() - FORGET_AFTER
    return value.filter(isTimer).filter((t) => t.endsAt === null || t.endsAt > oldest)
  } catch {
    return []
  }
}

let timers: readonly Timer[] | null = null
const listeners = new Set<() => void>()

function get(): readonly Timer[] {
  return (timers ??= load())
}

function set(next: readonly Timer[]) {
  timers = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage full or blocked: still works until the app is closed.
  }
  listeners.forEach((l) => l())
}

const change = (id: string, patch: (timer: Timer) => Partial<Timer>) =>
  set(get().map((t) => (t.id === id ? { ...t, ...patch(t) } : t)))

/** Call it from a tap: browsers only let a page make a sound after one. */
export function startTimer(timer: { name: string; pageId: string; ms: number }) {
  unlockAlarm()
  const { name, pageId, ms } = timer
  set([...get(), { id: newId(), name, pageId, endsAt: Date.now() + ms, left: ms }])
}

export function renameTimer(id: string, name: string) {
  change(id, () => ({ name }))
}

export function pauseTimer(id: string) {
  change(id, (t) => ({ endsAt: null, left: timeLeft(t, Date.now()) }))
}

export function resumeTimer(id: string) {
  unlockAlarm()
  change(id, (t) => ({ endsAt: Date.now() + t.left }))
}

export function removeTimer(id: string) {
  set(get().filter((t) => t.id !== id))
}

export function timeLeft(timer: Timer, now: number): number {
  return timer.endsAt === null ? timer.left : Math.max(0, timer.endsAt - now)
}

function onStorage(event: StorageEvent) {
  // Changed in another tab.
  if (event.key !== KEY && event.key !== null) return
  timers = null
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) window.removeEventListener("storage", onStorage)
  }
}

export function useTimers(): readonly Timer[] {
  return useSyncExternalStore(subscribe, get)
}
