import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react"
import { setCollapsed } from "./collapsed"
import { findDrop, type TreeDrop, type TreeRow } from "./treeDrop"

/** How far the mouse moves before it's a drag and not a click. */
const DRAG_DISTANCE = 5
/** How long a finger holds a page before it's a drag. Moving further before that scrolls. */
const HOLD_DELAY = 400
const HOLD_DISTANCE = 10
/** How long to hold a page over a folded one before that unfolds. */
const UNFOLD_DELAY = 600
/** How close to the edge of the scrolling area the tree scrolls by itself. */
const SCROLL_ZONE = 40
const SCROLL_STEP = 8
/** Height of the bar that covers the bottom of the screen on phones. */
const BOTTOM_BAR = 120

export interface PageDrag {
  id: string
  x: number
  y: number
  touch: boolean
  /** What happens on release. The line's position is relative to the tree. Null: nothing. */
  drop: TreeDrop | null
}

function readRows(root: HTMLElement): TreeRow[] {
  return [...root.querySelectorAll<HTMLElement>("[data-page-row]")].map((el) => {
    const { top, bottom, left } = el.getBoundingClientRect()
    return {
      id: el.dataset.pageRow!,
      parentId: el.dataset.parent || null,
      depth: Number(el.dataset.depth),
      top,
      bottom,
      left,
    }
  })
}

function scrollParent(el: HTMLElement): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p !== document.body) return p
  }
  return document.scrollingElement ?? document.documentElement
}

/**
 * Dragging pages in the page tree inside `root`. Rows are marked with `data-page-row` (the page's
 * id), `data-parent` and `data-depth`.
 */
export function usePageDrag(
  root: RefObject<HTMLElement | null>,
  onDrop: (id: string, drop: TreeDrop) => void,
) {
  const [drag, setDrag] = useState<PageDrag | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const ignoreClick = useRef(false)

  useEffect(() => () => stop.current?.(), [])

  // Keeps the page from scrolling during a drag. Has to be there before the finger goes down.
  useEffect(() => {
    const tree = root.current
    const onTouchMove = (e: TouchEvent) => {
      if ("draggingPage" in document.documentElement.dataset) e.preventDefault()
    }
    tree?.addEventListener("touchmove", onTouchMove, { passive: false })
    return () => tree?.removeEventListener("touchmove", onTouchMove)
  }, [root])

  function onPointerDown(e: ReactPointerEvent) {
    ignoreClick.current = false
    const tree = root.current
    const target = e.target as Element
    const row = target.closest<HTMLElement>("[data-page-row]")
    if (!tree || !row || target.closest("button")) return
    if (!e.isPrimary || e.button !== 0) return
    stop.current?.()

    const id = row.dataset.pageRow!
    const pointerId = e.pointerId
    const touch = e.pointerType !== "mouse"
    const grabbed = { x: e.clientX, y: e.clientY, left: row.getBoundingClientRect().left }
    let { x, y } = grabbed
    let active = false
    let drop: TreeDrop | null = null
    let frame = 0
    let unfold: { id: string; timer: number } | null = null

    const update = () => {
      drop = findDrop(readRows(tree), id, { y, left: grabbed.left + x - grabbed.x })
      const { top, left } = tree.getBoundingClientRect()
      const line = drop?.line && { y: drop.line.y - top, left: drop.line.left - left }
      setDrag({ id, x, y, touch, drop: drop && { ...drop, line: line ?? null } })

      const over = drop && !drop.line ? drop.parentId : null
      if (over === (unfold?.id ?? null)) return
      if (unfold) clearTimeout(unfold.timer)
      unfold = over
        ? { id: over, timer: window.setTimeout(() => setCollapsed([over], false), UNFOLD_DELAY) }
        : null
    }

    const scroller = scrollParent(tree)
    const scrollAtEdge = () => {
      const page = scroller === document.scrollingElement
      const area = scroller.getBoundingClientRect()
      const top = page ? 0 : area.top
      const bottom = page ? window.innerHeight - BOTTOM_BAR : area.bottom
      const before = scroller.scrollTop
      // Only towards where it's dragged, so that a page grabbed near an edge stays put at first.
      if (y < top + SCROLL_ZONE && y < grabbed.y - DRAG_DISTANCE) scroller.scrollTop -= SCROLL_STEP
      else if (y > bottom - SCROLL_ZONE && y > grabbed.y + DRAG_DISTANCE)
        scroller.scrollTop += SCROLL_STEP
      if (scroller.scrollTop !== before) update()
      frame = requestAnimationFrame(scrollAtEdge)
    }

    const begin = () => {
      active = true
      ignoreClick.current = true
      document.documentElement.dataset.draggingPage = ""
      frame = requestAnimationFrame(scrollAtEdge)
      update()
    }
    const hold = touch ? window.setTimeout(begin, HOLD_DELAY) : undefined

    const end = () => {
      stop.current = null
      listeners.abort()
      clearTimeout(hold)
      cancelAnimationFrame(frame)
      if (unfold) clearTimeout(unfold.timer)
      delete document.documentElement.dataset.draggingPage
      setDrag(null)
    }
    stop.current = end

    const listeners = new AbortController()
    const on = <K extends keyof WindowEventMap>(
      type: K,
      listener: (e: WindowEventMap[K]) => void,
    ) => window.addEventListener(type, listener, { signal: listeners.signal, capture: true })

    on("pointermove", (e) => {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (active) return update()
      const distance = Math.hypot(x - grabbed.x, y - grabbed.y)
      if (!touch && distance > DRAG_DISTANCE) begin()
      if (touch && distance > HOLD_DISTANCE) end()
    })
    on("pointerup", (e) => {
      if (e.pointerId !== pointerId) return
      // Exactly what was shown, even if someone else's change just moved the rows.
      end()
      if (drop) onDrop(id, drop)
    })
    on("pointercancel", (e) => e.pointerId === pointerId && end())
    // Holding a link would open the browser's menu for it.
    on("contextmenu", (e) => touch && e.preventDefault())
    on("blur", (e) => e.target === window && end())
    on("keydown", (e) => {
      if (e.key !== "Escape" || !active) return
      e.preventDefault()
      e.stopPropagation()
      end()
    })
  }

  /** Releasing a page on a link isn't a click on it. Keyboard clicks have no `detail`. */
  const onClickCapture = useCallback((e: MouseEvent) => {
    if (!ignoreClick.current || e.detail === 0) return
    ignoreClick.current = false
    e.preventDefault()
    e.stopPropagation()
  }, [])

  return { drag, handlers: { onPointerDown, onClickCapture } }
}
