/** "1 h 30 min" */
export function durationLabel(ms: number): string {
  const seconds = Math.round(ms / 1000)
  const parts = [
    [Math.floor(seconds / 3600), "h"],
    [Math.floor((seconds % 3600) / 60), "min"],
    [seconds % 60, "s"],
  ] as const
  return parts
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${n} ${unit}`)
    .join(" ")
}

/** What a timer in a recipe says: "Potatoes · 20 min", or only the time if it has no name. */
export function timerLabel(name: string, ms: number): string {
  return [name, durationLabel(ms)].filter(Boolean).join(" · ")
}
