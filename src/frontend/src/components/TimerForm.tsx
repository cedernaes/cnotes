import { useState } from "react"
import { parseMinutes } from "../lib/durations"
import { Button, Field } from "./ui"

/** Asks for the length of a new timer, and a name if you like. */
export function TimerForm({ onAdd }: { onAdd: (name: string, ms: number) => void }) {
  const [name, setName] = useState("")
  const [minutes, setMinutes] = useState("")
  const ms = parseMinutes(minutes)
  return (
    <form
      aria-label="New timer"
      onSubmit={(e) => {
        e.preventDefault()
        if (ms !== null) onAdd(name.trim(), ms)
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
        Add timer
      </Button>
    </form>
  )
}
