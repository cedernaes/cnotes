/** A visible row of the page tree, top to bottom. Positions are in the window's coordinates. */
export interface TreeRow {
  id: string
  parentId: string | null
  depth: number
  top: number
  bottom: number
  left: number
}

export interface TreeDrop {
  parentId: string | null
  /** The sibling it ends up right before, or null for last. */
  beforeId: string | null
  /** Where the page is inserted, or null when it's dropped on a page to go below it. */
  line: { y: number; left: number } | null
}

/**
 * Where a dragged page ends up if it's released now, or null if it stays where it is.
 *
 * The middle of a row puts the page below that row's page; the edges put it between two rows.
 * Below the last subpage of a page, several levels are possible. `left`, where the dragged row's
 * left edge would be, then picks the closest one.
 */
export function findDrop(
  rows: TreeRow[],
  draggedId: string,
  { y, left }: { y: number; left: number },
): TreeDrop | null {
  const start = rows.findIndex((r) => r.id === draggedId)
  const dragged = rows[start]
  if (!dragged) return null
  // The page's subpages come along, so none of them can be its new place.
  let end = start + 1
  while (end < rows.length && rows[end]!.depth > dragged.depth) end++
  const others = [...rows.slice(0, start), ...rows.slice(end)]
  const following = rows[end]
  const currentBefore = following?.depth === dragged.depth ? following.id : null
  const unlessUnchanged = (drop: TreeDrop) =>
    drop.parentId === dragged.parentId && drop.beforeId === currentBefore ? null : drop

  const under = rows.findIndex((r) => y < r.bottom)
  const index = under === -1 ? rows.length - 1 : under
  const row = rows[index]!
  let gap: number
  let lineY: number
  if (index >= start && index < end) {
    gap = start
    lineY = dragged.top
  } else {
    const part = (y - row.top) / (row.bottom - row.top)
    if (part > 0.25 && part < 0.75) {
      return unlessUnchanged({ parentId: row.id, beforeId: null, line: null })
    }
    gap = others.indexOf(row) + (part < 0.5 ? 0 : 1)
    lineY = part < 0.5 ? row.top : row.bottom
  }

  const next = others[gap]
  const places: (Omit<TreeDrop, "line"> & { left: number })[] = []
  if (next) places.push({ parentId: next.parentId, beforeId: next.id, left: next.left })
  // Last below each page that ends here.
  let above = others[gap - 1]
  while (above && above.depth > (next?.depth ?? -1)) {
    places.push({ parentId: above.parentId, beforeId: null, left: above.left })
    const parentId: string | null = above.parentId
    above = others.find((r) => r.id === parentId)
  }
  if (!places.length) return null
  const place = places.reduce((a, b) => (Math.abs(b.left - left) < Math.abs(a.left - left) ? b : a))
  return unlessUnchanged({
    parentId: place.parentId,
    beforeId: place.beforeId,
    line: { y: lineY, left: place.left },
  })
}
