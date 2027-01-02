import { durationLabel } from "@cnotes/shared"
import { Link, useLocation } from "@tanstack/react-router"
import { Pause, Play, X } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { beep } from "../lib/alarm"
import { clock, clockSince } from "../lib/durations"
import {
  pauseTimer,
  removeTimer,
  renameTimer,
  resumeTimer,
  timeLeft,
  useTimers,
  type Timer,
} from "../lib/timers"
import { usePages } from "../lib/workspace"
import { pageTitle } from "./PageLink"

/** An alarm nobody turns off goes quiet, but stays on screen. */
const RING_FOR = 5 * 60_000

/** The timers that are going, on every screen. Also what makes them ring. */
export function TimerBar() {
  const timers = useTimers()
  const path = useLocation({ select: (l) => l.pathname })
  const [now, setNow] = useState(() => Date.now())
  const counting = timers.some((t) => t.endsAt !== null)
  useEffect(() => {
    if (!counting) return
    const tick = () => setNow(Date.now())
    tick()
    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [counting, timers])

  const ringing = timers.some(
    (t) => t.endsAt !== null && now >= t.endsAt && now < t.endsAt + RING_FOR,
  )
  useEffect(() => {
    if (!ringing) return
    beep()
    const interval = setInterval(beep, 1500)
    return () => clearInterval(interval)
  }, [ringing])

  if (!timers.length) return null
  // Beside the button for a new page, where there is one.
  const besideButton = path === "/" || path === "/pages"
  return (
    <>
      {/* Lets you scroll the end of the page out from under the timers. */}
      <div
        aria-hidden
        className="shrink-0"
        style={{ height: `min(40dvh, ${timers.length * 3.5}rem)` }}
      />
      <section
        aria-label="Timers"
        className={`fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-3 z-20 max-h-[40dvh] overflow-y-auto rounded-xl border border-line bg-selected shadow-lg lg:right-4 lg:bottom-4 lg:left-auto lg:w-96 ${besideButton ? "right-22" : "right-3"}`}
      >
        <ul className="divide-y divide-line">
          {timers.map((t) => (
            <TimerRow key={t.id} timer={t} now={now} />
          ))}
        </ul>
      </section>
    </>
  )
}

/** Shows a long name on several lines. */
function fitContent(el: HTMLTextAreaElement | null) {
  if (!el) return
  el.style.height = "auto"
  el.style.height = `${el.scrollHeight}px`
}

function TimerRow({ timer, now }: { timer: Timer; now: number }) {
  const page = usePages().find((p) => p.id === timer.pageId)
  const left = timeLeft(timer, now)
  const done = left === 0
  return (
    <li className={`flex items-center gap-1 py-1 pr-1 pl-3 ${done ? "bg-accent text-canvas" : ""}`}>
      <div className="min-w-0 flex-1">
        <textarea
          ref={fitContent}
          aria-label="Timer name"
          rows={1}
          value={timer.name}
          placeholder="Timer"
          onChange={(e) => {
            renameTimer(timer.id, e.target.value.replace(/\n/g, " "))
            fitContent(e.target)
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className={`block max-h-24 w-full resize-none bg-transparent text-base font-medium outline-none focus:underline ${done ? "placeholder:text-canvas" : "placeholder:text-muted"}`}
        />
        {page && (
          <Link
            to="/p/$pageId"
            params={{ pageId: page.id }}
            className={`block truncate text-xs ${done ? "" : "text-muted"}`}
          >
            {pageTitle(page)}
          </Link>
        )}
      </div>
      <div className="px-1 text-right whitespace-nowrap">
        <span className="block leading-6 tabular-nums">
          <span role="timer" className="text-xl font-semibold">
            {done ? "Done" : clock(left)}
          </span>
          {done && timer.endsAt !== null && (
            <span className="text-sm font-medium"> {clockSince(timer.endsAt, now)} ago</span>
          )}
        </span>
        <span className={`block text-xs ${done ? "" : "text-muted"}`}>
          {done ? "" : "of "}
          {durationLabel(timer.total)}
        </span>
      </div>
      {!done &&
        (timer.endsAt === null ? (
          <RowButton label="Resume timer" onClick={() => resumeTimer(timer.id)}>
            <Play className="h-5 w-5" aria-hidden />
          </RowButton>
        ) : (
          <RowButton label="Pause timer" onClick={() => pauseTimer(timer.id)}>
            <Pause className="h-5 w-5" aria-hidden />
          </RowButton>
        ))}
      <RowButton label="Stop timer" onClick={() => removeTimer(timer.id)}>
        <X className="h-5 w-5" aria-hidden />
      </RowButton>
    </li>
  )
}

function RowButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg"
    >
      {children}
    </button>
  )
}
