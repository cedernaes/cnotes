import { ARCHIVE_DAYS, type PageMeta } from "@cnotes/shared"

const DAY = 24 * 60 * 60 * 1000

/** How long an archived page has before it is deleted permanently, such as "12 days left". */
export function timeLeft({ archivedAt }: Pick<PageMeta, "archivedAt">, now = Date.now()): string {
  // The server hasn't noted the time yet, so the days haven't started counting.
  if (!archivedAt) return `${ARCHIVE_DAYS} days left`
  const days = Math.min(ARCHIVE_DAYS, Math.ceil((archivedAt + ARCHIVE_DAYS * DAY - now) / DAY))
  return days > 1 ? `${days} days left` : "Less than a day left"
}
