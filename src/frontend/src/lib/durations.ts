// Finds cooking times in text, in Swedish and English: "10 minuter", "20–25 min", "1,5 h".

export interface Duration {
  ms: number
  /** Where it ends in the text. */
  end: number
}

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

const FRACTIONS: Record<string, number> = { "¼": 0.25, "½": 0.5, "¾": 0.75 }
const NUMBER = "(?:\\d+(?:[.,]\\d+)?\\s?[¼½¾]?|[¼½¾])"
const UNITS = {
  h: "timmars?|timmes?|tim|hours?|hrs?|h",
  min: "minuters?|minuts?|minutes?|mins?",
  s: "sekunders?|sekunds?|sek|seconds?|secs?",
}
// Of a range, the shorter time: it's when to start checking.
const DURATION = new RegExp(
  `(?<![\\p{L}\\d.,/])(${NUMBER})(?:\\s?[-–—]\\s?${NUMBER})?[\\s-]?` +
    `(?:(?<h>${UNITS.h})|(?<min>${UNITS.min})|(?<s>${UNITS.s}))(?![\\p{L}\\d])`,
  "giu",
)

function toNumber(text: string): number {
  const fraction = FRACTIONS[text.at(-1) ?? ""]
  const whole = fraction === undefined ? text : text.slice(0, -1)
  return Number(whole.trim().replace(",", ".") || 0) + (fraction ?? 0)
}

export function findDurations(text: string): Duration[] {
  const found: (Duration & { hours: boolean })[] = []
  for (const match of text.matchAll(DURATION)) {
    const unit = match.groups?.h ? HOUR : match.groups?.min ? MINUTE : SECOND
    const ms = Math.round(toNumber(match[1]!) * unit)
    const end = match.index + match[0].length
    const last = found.at(-1)
    // "1 timme och 30 minuter" is one time.
    if (
      last?.hours &&
      unit === MINUTE &&
      /^\s*(?:och|and|,)?\s*$/i.test(text.slice(last.end, match.index))
    ) {
      last.ms += ms
      last.end = end
      last.hours = false
    } else if (ms > 0) found.push({ ms, end, hours: unit === HOUR })
  }
  return found.map(({ ms, end }) => ({ ms, end }))
}

/**
 * The length of a timer from what's typed as hours, minutes and seconds. Empty fields count as 0,
 * and 90 minutes is fine. Null when it's no time at all, or more than a day.
 */
export function toDuration(hours: string, minutes: string, seconds: string): number | null {
  const ms = Number(hours) * HOUR + Number(minutes) * MINUTE + Number(seconds) * SECOND
  return ms > 0 && ms <= 24 * HOUR ? ms : null
}

/** Time left, as "7:42" or "1:07:42". */
export function clock(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / SECOND))
  const pad = (n: number) => String(n).padStart(2, "0")
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  return `${h ? `${h}:${pad(m)}` : m}:${pad(seconds % 60)}`
}

/** How long ago something was, as on a clock. Counts whole seconds that have passed. */
export function clockSince(time: number, now: number): string {
  return clock(Math.floor(Math.max(0, now - time) / SECOND) * SECOND)
}

/** What `toDuration` does, the other way around, for changing a timer. Leaves out what's 0. */
export function splitDuration(ms: number): [hours: string, minutes: string, seconds: string] {
  const seconds = Math.round(ms / SECOND)
  const text = (n: number) => (n ? String(n) : "")
  return [
    text(Math.floor(seconds / 3600)),
    text(Math.floor((seconds % 3600) / 60)),
    text(seconds % 60),
  ]
}
