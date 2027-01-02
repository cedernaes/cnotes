import { useState } from "react"
import { toDuration } from "../lib/durations"
import { Button } from "./ui"

/** Asks for the length of a new timer, and a name if you like. */
export function TimerForm({ onAdd }: { onAdd: (name: string, ms: number) => void }) {
  const [name, setName] = useState("")
  const [hours, setHours] = useState("")
  const [minutes, setMinutes] = useState("")
  const [seconds, setSeconds] = useState("")
  const ms = toDuration(hours, minutes, seconds)
  return (
    <form
      aria-label="New timer"
      onSubmit={(e) => {
        e.preventDefault()
        if (ms !== null) onAdd(name.trim(), ms)
      }}
      className="absolute top-full left-3 z-30 mt-1 w-64 space-y-3 rounded-xl border border-line bg-surface p-3 shadow-lg"
    >
      <label className="block space-y-1">
        <span className="text-sm font-medium">Name (optional)</span>
        <textarea
          rows={2}
          value={name}
          onChange={(e) => setName(e.target.value.replace(/\n/g, " "))}
          className="block w-full rounded-lg border border-line bg-surface px-3 py-2 text-base"
        />
      </label>
      <div className="grid grid-cols-3 gap-2">
        <NumberField label="Hours" value={hours} onChange={setHours} />
        <NumberField label="Minutes" value={minutes} onChange={setMinutes} autoFocus />
        <NumberField label="Seconds" value={seconds} onChange={setSeconds} />
      </div>
      <Button type="submit" disabled={ms === null} className="w-full">
        Add timer
      </Button>
    </form>
  )
}

function NumberField({
  label,
  value,
  onChange,
  autoFocus,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
        placeholder="0"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        className="block min-h-11 w-full rounded-lg border border-line bg-surface px-2 text-center text-lg tabular-nums placeholder:text-muted"
      />
    </label>
  )
}
