/** "Good morning, Sara", by the clock on this device. */
export function greeting(name: string, hour = new Date().getHours()): string {
  const part =
    hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : "evening"
  // People without a display name are shown by their username, which is often lower case.
  return `Good ${part}, ${name.charAt(0).toUpperCase()}${name.slice(1)}`
}
