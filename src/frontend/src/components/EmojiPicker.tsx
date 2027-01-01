import { firstEmoji, splitLeadingEmoji, type PageMeta } from "@cnotes/shared"
import { useEffect, useRef, useState } from "react"

// A short household selection; any other emoji can be typed or pasted.
const COMMON = [
  "🏠 🛒 🍽️ 🍳 🥦 🍎 🍞 ☕",
  "🧹 🧺 🧼 🗑️ 🔧 🔨 💡 🔌",
  "🛋️ 🛏️ 🛁 🚿 🪴 🌱 🌳 ❄️",
  "🚗 🚲 ✈️ 🧳 🏕️ 🏖️ 🗺️ ⛵",
  "📄 📚 📅 📌 📷 💻 📞 🔑",
  "💰 🧾 💊 🩺 🎁 🎉 🎄 🎵",
  "👶 🐶 🐱 ⚽ 🧶 🎨 ⭐ ❤️",
].flatMap((row) => row.split(" "))

/** Shows the page's emoji, and lets you pick, type or remove it. */
export function EmojiPicker({
  page,
  onChange,
}: {
  page: PageMeta
  onChange: (patch: { emoji: string; title?: string }) => void
}) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // Pages from before emojis had their own field have it typed in the title.
  const inTitle = splitLeadingEmoji(page.title)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  const choose = (patch: { emoji: string; title?: string }) => {
    onChange(patch)
    setText("")
    setOpen(false)
    button.current?.focus()
  }

  return (
    <div ref={root} className="relative -ml-2">
      <button
        ref={button}
        type="button"
        aria-label={page.emoji ? `Change emoji ${page.emoji}` : "Add emoji"}
        title={page.emoji ? "Change emoji" : "Add emoji"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-lg text-2xl hover:bg-stone-200 dark:hover:bg-stone-800"
      >
        {page.emoji || (
          <svg
            viewBox="0 0 24 24"
            className="h-6 w-6 text-stone-400"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M15 4.5A8.5 8.5 0 1 0 19.5 9M19 2v6M16 5h6M8 14.5a4 4 0 0 0 6 0M8.5 10h.01M13.5 10h.01" />
          </svg>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Page emoji"
          className="absolute left-0 z-30 mt-1 w-80 max-w-[calc(100vw-1rem)] space-y-2 rounded-xl border border-stone-200 bg-white p-2 shadow-lg dark:border-stone-700 dark:bg-stone-800"
        >
          {inTitle && (
            <button
              type="button"
              onClick={() => choose(inTitle)}
              className="min-h-11 w-full rounded-lg bg-amber-100 px-3 text-left text-sm dark:bg-amber-900/60"
            >
              Move {inTitle.emoji} here from the title
            </button>
          )}
          <div className="grid grid-cols-8">
            {COMMON.map((emoji) => (
              <button
                key={emoji}
                type="button"
                aria-label={emoji}
                onClick={() => choose({ emoji })}
                className={`flex h-10 items-center justify-center rounded-lg text-xl hover:bg-stone-200 dark:hover:bg-stone-700 ${
                  emoji === page.emoji ? "bg-stone-200 dark:bg-stone-700" : ""
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
          <input
            value={text}
            aria-label="Another emoji"
            placeholder="Type or paste another emoji"
            autoComplete="off"
            onChange={(e) => {
              const emoji = firstEmoji(e.target.value)
              if (emoji) choose({ emoji })
              else setText(e.target.value)
            }}
            className="block min-h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-base dark:border-stone-600 dark:bg-stone-900"
          />
          {page.emoji && (
            <button
              type="button"
              onClick={() => choose({ emoji: "" })}
              className="min-h-11 w-full rounded-lg text-sm hover:bg-stone-100 dark:hover:bg-stone-700"
            >
              Remove emoji
            </button>
          )}
        </div>
      )}
    </div>
  )
}
