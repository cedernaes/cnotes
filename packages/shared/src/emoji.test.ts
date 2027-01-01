import { expect, test } from "vitest"
import { splitLeadingEmoji } from "./emoji"

test("splits an emoji off the start of a title", () => {
  expect(splitLeadingEmoji("🛒 Inköp")).toEqual({ emoji: "🛒", title: "Inköp" })
  expect(splitLeadingEmoji("👍🏽Bra")).toEqual({ emoji: "👍🏽", title: "Bra" })
  expect(splitLeadingEmoji("🏠")).toEqual({ emoji: "🏠", title: "" })
  expect(splitLeadingEmoji("👨‍👩‍👧 Familj")).toEqual({ emoji: "👨‍👩‍👧", title: "Familj" })
  expect(splitLeadingEmoji("🇸🇪🇳🇴")).toEqual({ emoji: "🇸🇪", title: "🇳🇴" })
  expect(splitLeadingEmoji("Inköp 🛒")).toBeNull()
  expect(splitLeadingEmoji("2027")).toBeNull()
  expect(splitLeadingEmoji("")).toBeNull()
})
