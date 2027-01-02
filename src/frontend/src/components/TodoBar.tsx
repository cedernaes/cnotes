import { useState } from "react"

const key = (pageId: string) => `cnotes:hide-done:${pageId}`

/** Whether ticked items are hidden on a page. Kept per device, not synced. */
export function useHideDone(pageId: string) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key(pageId)) !== null
    } catch {
      return false
    }
  })
  const change = (value: boolean) => {
    setHidden(value)
    try {
      if (value) localStorage.setItem(key(pageId), "1")
      else localStorage.removeItem(key(pageId))
    } catch {
      // Storage full or blocked: still works until the page is closed.
    }
  }
  return [hidden, change] as const
}

/**
 * What to do with the ticked items of a to-do page. Always there, also when nothing is ticked, so
 * that the list doesn't jump when you tick the first item.
 */
export function TodoBar({
  done,
  total,
  hidden,
  onHide,
  onUncheck,
  onClear,
}: {
  done: number
  total: number
  hidden: boolean
  onHide: (hidden: boolean) => void
  onUncheck: () => void
  onClear: () => void
}) {
  const button = "min-h-10 rounded-lg px-2 hover:bg-surface disabled:opacity-40"
  return (
    <div className="flex items-center gap-1 px-4 pb-1 text-sm text-muted lg:px-8">
      <span className="mr-auto tabular-nums">
        {done} of {total} done
      </span>
      <button
        type="button"
        aria-pressed={hidden}
        onClick={() => onHide(!hidden)}
        className={`${button} ${hidden ? "text-accent" : ""}`}
      >
        Hide done
      </button>
      <button type="button" disabled={!done} onClick={onUncheck} className={button}>
        Uncheck all
      </button>
      <button
        type="button"
        disabled={!done}
        onClick={onClear}
        aria-label={`Clear checked (${done})`}
        title="Remove checked items"
        className={button}
      >
        Clear
      </button>
    </div>
  )
}
