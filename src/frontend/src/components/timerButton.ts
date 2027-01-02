import { durationLabel, timerLabel } from "@cnotes/shared"
import { clock } from "../lib/durations"
import { getTimer, subscribeToTimers, timeLeft, toggleTimer } from "../lib/timers"

export interface TimerButtonOptions {
  /** Which button this is, so that it finds the timer it started, also after a reload. */
  source: string
  pageId: string
  ms: number
  /** Said by screen readers and shown on hover. In the text, a long name would take up room. */
  label: string
  /** Name for the timer when it starts. */
  name: () => string
}

/** The buttons on screen. They share one clock, which only runs while one of their timers does. */
const shown = new Set<() => boolean>()
let unsubscribe: (() => void) | null = null
let interval: ReturnType<typeof setInterval> | null = null

function refreshAll() {
  let counting = false
  for (const refresh of shown) counting = refresh() || counting
  if (counting) interval ??= setInterval(refreshAll, 250)
  else if (interval) {
    clearInterval(interval)
    interval = null
  }
}

/**
 * A button in the text that starts a timer. While the timer goes, the button is highlighted, and
 * shows the time left with a circle that fills up. Pressing it then pauses and resumes the timer,
 * and turns off the alarm when the time is up.
 */
export function createTimerButton({ source, pageId, ms, label, name }: TimerButtonOptions) {
  const dom = document.createElement("button")
  const circle = document.createElement("span")
  const text = document.createElement("span")
  dom.type = "button"
  dom.className = "recipe-timer"
  dom.contentEditable = "false"
  if (label) dom.title = label
  circle.setAttribute("aria-hidden", "true")
  dom.append(circle, text)
  // Keeps the on-screen keyboard closed.
  dom.addEventListener("mousedown", (event) => event.preventDefault())
  dom.addEventListener("click", () => toggleTimer({ source, pageId, ms, name: name() }))

  /** Shows the timer as it is now. True while it's counting down. */
  const refresh = () => {
    const timer = getTimer(source)
    const left = timer ? timeLeft(timer, Date.now()) : ms
    const state = !timer ? "idle" : !left ? "done" : timer.endsAt === null ? "paused" : "running"
    const action = { idle: "Start", running: "Pause", paused: "Resume", done: "Stop" }[state]
    dom.dataset.state = state
    circle.className = timer ? "recipe-timer-circle" : ""
    circle.textContent = timer ? "" : "▷"
    circle.style.setProperty("--filled", timer ? `${(1 - left / timer.total) * 100}%` : "0%")
    text.textContent = !timer ? durationLabel(ms) : state === "done" ? "Done" : clock(left)
    dom.setAttribute("aria-label", `${action} timer: ${timerLabel(label, ms)}`)
    return state === "running"
  }

  shown.add(refresh)
  unsubscribe ??= subscribeToTimers(refreshAll)
  refreshAll()
  return {
    dom,
    destroy() {
      shown.delete(refresh)
      if (!shown.size) {
        unsubscribe?.()
        unsubscribe = null
      }
      refreshAll()
    },
  }
}
