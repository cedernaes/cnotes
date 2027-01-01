import { compareSiblings, type PageMeta } from "@cnotes/shared"
import { generateNKeysBetween } from "fractional-indexing"

type Sibling = Pick<PageMeta, "id" | "title" | "order">

/**
 * The order strings that put a page right before `beforeId`, or last if that is null or not among
 * the siblings. Usually only the page itself gets a new one. Siblings can share the same order
 * string, when they were added on two devices at once; those after the page then get new ones too.
 */
export function orderBefore(
  id: string,
  siblings: Sibling[],
  beforeId: string | null,
): Map<string, string> {
  const others = siblings.filter((p) => p.id !== id).sort(compareSiblings)
  const found = others.findIndex((p) => p.id === beforeId)
  const index = found === -1 ? others.length : found
  const previous = others[index - 1]?.order ?? null
  let end = index
  while (previous !== null && end < others.length && others[end]!.order === previous) end++
  const ids = [id, ...others.slice(index, end).map((p) => p.id)]
  const keys = generateNKeysBetween(previous, others[end]?.order ?? null, ids.length)
  return new Map(ids.map((id, i) => [id, keys[i]!]))
}
