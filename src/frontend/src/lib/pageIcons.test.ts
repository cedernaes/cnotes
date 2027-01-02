import { expect, test } from "vitest"
import { ICON_GROUPS, pageIcon, searchIcons } from "./pageIcons"

const found = (query: string) => searchIcons(query).flatMap((g) => g.icons.map((i) => i.name))

test("icon names are unique", () => {
  const names = ICON_GROUPS.flatMap((g) => g.icons.map((i) => i.name))
  expect(new Set(names).size).toBe(names.length)
})

test("finds icons by English and Swedish words", () => {
  expect(found("dishw")).toEqual(["dishwasher"])
  expect(found("diskmaskin")).toEqual(["dishwasher"])
  expect(found("kok")).toContain("cooking-pot")
  expect(found("Inköp")).toContain("shopping-cart")
  expect(found("xyz")).toEqual([])
  expect(found(" ")).toHaveLength(ICON_GROUPS.flatMap((g) => g.icons).length)
})

test("shows emojis from before icons as the matching icon", () => {
  expect(pageIcon({ icon: "", emoji: "🛒" })?.name).toBe("shopping-cart")
  expect(pageIcon({ icon: "", emoji: "❄️" })?.name).toBe("snowflake")
  expect(pageIcon({ icon: "car", emoji: "🛒" })?.name).toBe("car")
  expect(pageIcon({ icon: "", emoji: "🦄" })).toBeNull()
  expect(pageIcon({ icon: "", emoji: "" })).toBeNull()
  expect(pageIcon({ icon: "", emoji: "", type: "recipe" })?.name).toBe("chef-hat")
  expect(pageIcon({ icon: "car", emoji: "", type: "recipe" })?.name).toBe("car")
})
