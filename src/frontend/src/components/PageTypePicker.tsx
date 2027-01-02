import { PAGE_TYPES, type PageType } from "@cnotes/shared"

const LABELS: Record<PageType, string> = { text: "Text", todo: "To-do", recipe: "Recipe" }

/** Buttons for choosing what a page is for. */
export function PageTypePicker({
  type,
  onChange,
}: {
  type: PageType
  onChange: (type: PageType) => void
}) {
  return (
    <div role="group" aria-label="Page type">
      <p className="text-xs text-muted">Page type</p>
      <div className="mt-1 flex gap-1">
        {PAGE_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={t === type}
            onClick={() => onChange(t)}
            className={`min-h-10 rounded-lg border px-3 text-sm ${t === type ? "border-accent bg-selected" : "border-line hover:bg-selected"}`}
          >
            {LABELS[t]}
          </button>
        ))}
      </div>
    </div>
  )
}
