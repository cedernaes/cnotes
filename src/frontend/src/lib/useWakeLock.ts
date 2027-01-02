import { useEffect, useState } from "react"

export const canKeepScreenOn = () => "wakeLock" in navigator

/** Keeps the screen from turning off while `on`, for as long as the component is mounted. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !canKeepScreenOn()) return
    let lock: WakeLockSentinel | null = null
    let ended = false
    const request = async () => {
      // The browser lets go of it whenever the app is out of view.
      if (document.visibilityState !== "visible") return
      try {
        const next = await navigator.wakeLock.request("screen")
        if (ended) void next.release()
        else lock = next
      } catch {
        // Refused, for example in low power mode.
      }
    }
    void request()
    document.addEventListener("visibilitychange", request)
    return () => {
      ended = true
      document.removeEventListener("visibilitychange", request)
      void lock?.release()
    }
  }, [on])
}

/** The same, with its on/off state. */
export function useKeepScreenOn() {
  const [on, setOn] = useState(false)
  useWakeLock(on)
  return [on, setOn] as const
}
