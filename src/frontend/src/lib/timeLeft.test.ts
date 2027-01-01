import { expect, it } from "vitest"
import { timeLeft } from "./timeLeft"

const DAY = 24 * 60 * 60 * 1000

it("counts down from the day the page was archived", () => {
  expect(timeLeft({ archivedAt: 0 }, 100 * DAY)).toBe("30 days left")
  expect(timeLeft({ archivedAt: 100 * DAY }, 100 * DAY)).toBe("30 days left")
  expect(timeLeft({ archivedAt: 100 * DAY }, 101.5 * DAY)).toBe("29 days left")
  expect(timeLeft({ archivedAt: 100 * DAY }, 128.5 * DAY)).toBe("2 days left")
  expect(timeLeft({ archivedAt: 100 * DAY }, 129.5 * DAY)).toBe("Less than a day left")
  // The server cleans once an hour, so it may be a little late.
  expect(timeLeft({ archivedAt: 100 * DAY }, 130.01 * DAY)).toBe("Less than a day left")
})
