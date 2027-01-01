import { expect, test } from "vitest"
import { firstEmoji, splitLeadingEmoji } from "./emoji"

test("finds whole emojis", () => {
  expect(firstEmoji("🛒")).toBe("🛒")
  expect(firstEmoji("abc 👨‍👩‍👧 x")).toBe("👨‍👩‍👧")
  expect(firstEmoji("🇸🇪🇳🇴")).toBe("🇸🇪")
  expect(firstEmoji("❤️")).toBe("❤️")
  expect(firstEmoji("1️⃣")).toBe("1️⃣")
  expect(firstEmoji("Mjölk 2")).toBeNull()
  expect(firstEmoji("")).toBeNull()
})

test("splits an emoji off the start of a title", () => {
  expect(splitLeadingEmoji("🛒 Inköp")).toEqual({ emoji: "🛒", title: "Inköp" })
  expect(splitLeadingEmoji("👍🏽Bra")).toEqual({ emoji: "👍🏽", title: "Bra" })
  expect(splitLeadingEmoji("🏠")).toEqual({ emoji: "🏠", title: "" })
  expect(splitLeadingEmoji("Inköp 🛒")).toBeNull()
  expect(splitLeadingEmoji("2027")).toBeNull()
  expect(splitLeadingEmoji("")).toBeNull()
})
