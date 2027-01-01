import { useEffect, useRef, useState } from "react"
import type { Workbox } from "workbox-window"

/** Registers the service worker and offers a reload when a new version is ready. */
export function UpdatePrompt() {
  const wbRef = useRef<Workbox | null>(null)
  const [waiting, setWaiting] = useState(false)

  useEffect(() => {
    if (import.meta.env.DEV || !("serviceWorker" in navigator)) return
    let cancelled = false
    void import("workbox-window").then(({ Workbox }) => {
      if (cancelled) return
      const wb = new Workbox("/sw.js")
      wb.addEventListener("waiting", () => setWaiting(true))
      // Reload only when an update takes over, not on the very first install.
      wb.addEventListener("controlling", (event) => {
        if (event.isUpdate) window.location.reload()
      })
      wbRef.current = wb
      void wb.register()
    })
    // Ask the browser to keep offline data (helps against eviction on iOS).
    void navigator.storage?.persist?.()
    return () => {
      cancelled = true
    }
  }, [])

  if (!waiting) return null

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 z-30 mx-auto flex max-w-md items-center justify-between gap-4 rounded-lg bg-stone-800 p-3 text-sm text-white shadow-lg"
    >
      <span>A new version is available.</span>
      <span className="flex gap-2">
        <button className="rounded px-2 py-1" onClick={() => setWaiting(false)}>
          Later
        </button>
        <button
          className="rounded bg-white px-2 py-1 text-stone-900"
          onClick={() => wbRef.current?.messageSkipWaiting()}
        >
          Reload
        </button>
      </span>
    </div>
  )
}
