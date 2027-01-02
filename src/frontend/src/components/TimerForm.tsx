import { useState } from "react"
import { parseMinutes } from "../lib/durations"
import { startTimer } from "../lib/timers"
import { Button, Field } from "./ui"

/** Starts a timer of your own, with a name if you like. */
export function TimerForm({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const [name, setName] = useState("")
  const [minutes, setMinutes] = useState("")
  const ms = parseMinutes(minutes)
  return (
    <form
      aria-label="New timer"
      onSubmit={(e) => {
        e.preventDefault()
        if (ms === null) return
        startTimer({ name: name.trim(), pageId, ms })
        onClose()
      }}
      className="absolute top-full left-3 z-30 mt-1 w-64 space-y-3 rounded-xl border border-line bg-surface p-3 shadow-lg"
    >
      <Field
        label="Name (optional)"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoComplete="off"
      />
      <Field
        label="Minutes"
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
        inputMode="decimal"
        autoComplete="off"
        autoFocus
      />
      <Button type="submit" disabled={ms === null} className="w-full">
        Start timer
      </Button>
    </form>
  )
}
