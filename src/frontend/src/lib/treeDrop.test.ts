import { describe, expect, it } from "vitest"
import { findDrop, type TreeRow } from "./treeDrop"

const row = (id: string, parentId: string | null, depth: number, index: number): TreeRow => ({
  id,
  parentId,
  depth,
  top: index * 40,
  bottom: index * 40 + 40,
  left: depth * 20,
})

// home
//   boiler
//     manual
//   garden
// food
const rows = [
  row("home", null, 0, 0),
  row("boiler", "home", 1, 1),
  row("manual", "boiler", 2, 2),
  row("garden", "home", 1, 3),
  row("food", null, 0, 4),
]
const TOP = 2
const MIDDLE = 20
const BOTTOM = 38
const at = (id: string, part: number, left = 0) => ({
  y: rows.find((r) => r.id === id)!.top + part,
  left,
})

describe("findDrop", () => {
  it("puts a page below the page it's dropped on", () => {
    expect(findDrop(rows, "food", at("garden", MIDDLE))).toEqual({
      parentId: "garden",
      beforeId: null,
      line: null,
    })
  })

  it("puts a page between two others", () => {
    const drop = { parentId: "home", beforeId: "garden", line: { y: 120, left: 20 } }
    expect(findDrop(rows, "food", at("garden", TOP, 20))).toEqual(drop)
    expect(findDrop(rows, "food", at("home", TOP))).toMatchObject({ beforeId: "home" })
    expect(findDrop(rows, "food", at("home", BOTTOM))).toMatchObject({
      parentId: "home",
      beforeId: "boiler",
    })
  })

  it("lets the horizontal position pick the level where several end", () => {
    const pick = (left: number) => findDrop(rows, "food", at("manual", BOTTOM, left))
    expect(pick(40)).toMatchObject({ parentId: "boiler", beforeId: null, line: { left: 40 } })
    expect(pick(20)).toMatchObject({ parentId: "home", beforeId: "garden", line: { left: 20 } })
    expect(findDrop(rows, "boiler", at("food", BOTTOM, 20))).toMatchObject({
      parentId: null,
      beforeId: null,
    })
  })

  it("moves a page out a level by dragging it sideways", () => {
    expect(findDrop(rows, "garden", at("garden", MIDDLE, 0))).toMatchObject({
      parentId: null,
      beforeId: "food",
    })
  })

  it("never puts a page below itself or its subpages", () => {
    for (let y = 0; y < 200; y += 5) {
      for (const left of [0, 20, 40, 60]) {
        const drop = findDrop(rows, "boiler", { y, left })
        expect(["boiler", "manual"]).not.toContain(drop?.parentId)
        expect(["boiler", "manual"]).not.toContain(drop?.beforeId)
      }
    }
  })

  it("is null where the page already is", () => {
    expect(findDrop(rows, "boiler", at("boiler", MIDDLE, 20))).toBeNull()
    expect(findDrop(rows, "boiler", at("home", BOTTOM, 20))).toBeNull()
    expect(findDrop(rows, "boiler", at("garden", TOP, 20))).toBeNull()
    expect(findDrop(rows, "garden", at("home", MIDDLE))).toBeNull()
  })

  it("uses the closest row above and below the tree", () => {
    expect(findDrop(rows, "garden", { y: -50, left: 0 })).toMatchObject({ beforeId: "home" })
    expect(findDrop(rows, "garden", { y: 900, left: 0 })).toMatchObject({
      parentId: null,
      beforeId: null,
    })
  })
})
