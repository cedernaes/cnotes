import { compareSiblings } from "@cnotes/shared"
import { describe, expect, it } from "vitest"
import { orderBefore } from "./pageOrder"

const page = (id: string, order: string) => ({ id, title: id, order })

/** Ids in the order they show after the move. */
function move(id: string, siblings: ReturnType<typeof page>[], beforeId: string | null) {
  const orders = orderBefore(id, siblings, beforeId)
  const others = siblings.filter((p) => p.id !== id)
  return [...others, page(id, "")]
    .map((p) => ({ ...p, order: orders.get(p.id) ?? p.order }))
    .sort(compareSiblings)
    .map((p) => p.id)
    .join("")
}

describe("orderBefore", () => {
  const abc = [page("a", "a0"), page("b", "a1"), page("c", "a2")]

  it("moves a page first, between and last among its siblings", () => {
    expect(move("c", abc, "a")).toBe("cab")
    expect(move("c", abc, "b")).toBe("acb")
    expect(move("a", abc, null)).toBe("bca")
  })

  it("places a page that comes from somewhere else", () => {
    expect(move("x", abc, "b")).toBe("axbc")
    expect(move("x", [], null)).toBe("x")
  })

  it("changes only the moved page", () => {
    expect([...orderBefore("c", abc, "b").keys()]).toEqual(["c"])
  })

  it("puts the page last when the one it should be before is gone", () => {
    expect(move("a", abc, "gone")).toBe("bca")
  })

  it("separates siblings with the same order", () => {
    const same = [page("a", "a0"), page("b", "a0"), page("c", "a0"), page("d", "a1")]
    expect(move("x", same, "b")).toBe("axbcd")
    expect(move("d", same, "c")).toBe("abdc")
    expect(move("x", same, "a")).toBe("xabcd")
  })
})
