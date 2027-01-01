import type { Editor } from "@tiptap/core"
import { Check, ChevronDown } from "lucide-react"
import type { Ref } from "react"
import { HEADING_LEVELS, type HeadingLevel } from "./editorExtensions"

/** The level of the heading the cursor is in, or null outside headings. */
export function activeHeading(editor: Editor): HeadingLevel | null {
  return HEADING_LEVELS.find((level) => editor.isActive("heading", { level })) ?? null
}

/** Toolbar button that shows the level of the heading the cursor is in. */
export function HeadingButton({
  ref,
  level,
  open,
  onClick,
}: {
  ref: Ref<HTMLButtonElement>
  level: HeadingLevel | null
  open: boolean
  onClick: () => void
}) {
  const label = level ? `Heading ${level}` : "Heading"
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      aria-haspopup="menu"
      aria-expanded={open}
      // Keeps the cursor, and the keyboard on phones, in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-10 w-13 shrink-0 items-center justify-center gap-0.5 rounded-lg font-medium ${level ? "bg-selected" : "hover:bg-surface"}`}
    >
      <span aria-hidden>H{level}</span>
      <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden />
    </button>
  )
}

const LEVEL_STYLE: Record<HeadingLevel, string> = {
  1: "text-2xl font-semibold",
  2: "text-xl font-semibold",
  3: "text-lg font-semibold",
  4: "font-semibold",
}

/** The heading levels to choose from, and plain text. */
export function HeadingMenu({
  editor,
  level,
  left,
  onClose,
}: {
  editor: Editor
  level: HeadingLevel | null
  left: number
  onClose: () => void
}) {
  return (
    <div
      role="menu"
      aria-label="Heading"
      style={{ left }}
      className="absolute top-full z-30 mt-1 w-52 rounded-xl border border-line bg-surface py-1 shadow-lg"
    >
      {[...HEADING_LEVELS, null].map((option) => (
        <button
          key={option ?? "text"}
          type="button"
          role="menuitemradio"
          aria-checked={option === level}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            const chain = editor.chain().focus()
            if (option) chain.setHeading({ level: option }).run()
            else chain.setParagraph().run()
            onClose()
          }}
          className="flex min-h-11 w-full items-center justify-between px-4 text-left hover:bg-selected"
        >
          <span className={option ? LEVEL_STYLE[option] : ""}>
            {option ? `Heading ${option}` : "Normal text"}
          </span>
          {option === level && <Check className="h-4 w-4 text-accent" aria-hidden />}
        </button>
      ))}
    </div>
  )
}
