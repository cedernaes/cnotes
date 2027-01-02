import { durationLabel } from "@cnotes/shared"
import { expect, it } from "vitest"
import { clock, findDurations, clockSince, splitDuration, toDuration } from "./durations"

const labels = (text: string) => findDurations(text).map((d) => durationLabel(d.ms))

it("finds times in Swedish and English", () => {
  expect(labels("Låt svälla i 10 minuter.")).toEqual(["10 min"])
  expect(labels("Stek 2-3 min per sida, vila 1 minut")).toEqual(["2 min", "1 min"])
  expect(labels("Grädda 20–25 minuter")).toEqual(["20 min"])
  expect(labels("Bake for 1.5 hours")).toEqual(["1 h 30 min"])
  expect(labels("Jäs 1,5 h eller 1½ timme")).toEqual(["1 h 30 min", "1 h 30 min"])
  expect(labels("Koka i 1 timme och 15 minuter")).toEqual(["1 h 15 min"])
  expect(labels("Vispa 30 sek")).toEqual(["30 s"])
})

it("doesn't take amounts for times", () => {
  expect(labels("2 hg ost, 3 tsk salt, 10 minitomater, 200 grader, 4 små, 2 msk")).toEqual([])
  expect(labels("1 1/2 timme, 0 min")).toEqual([])
})

it("says where a time ends, for the button after it", () => {
  const text = "Koka 5 min. Rör."
  expect(text.slice(0, findDurations(text)[0]!.end)).toBe("Koka 5 min")
})

it("reads typed times and writes time left", () => {
  expect(toDuration("1", "30", "15")).toBe(5_415_000)
  expect(toDuration("", "90", "")).toBe(5_400_000)
  expect(toDuration("", "", "45")).toBe(45_000)
  expect(toDuration("", "0", "")).toBeNull()
  expect(clockSince(1000, 1900)).toBe("0:00")
  expect(clockSince(1000, 3900)).toBe("0:02")
  expect(clockSince(1000, 3_726_000)).toBe("1:02:05")
  expect(splitDuration(5_415_000)).toEqual(["1", "30", "15"])
  expect(splitDuration(600_000)).toEqual(["", "10", ""])
  expect(toDuration("25", "", "")).toBeNull()
  expect(clock(461_200)).toBe("7:42")
  expect(clock(3_600_000 + 5_000)).toBe("1:00:05")
  expect(clock(-5)).toBe("0:00")
})
