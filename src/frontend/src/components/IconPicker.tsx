import { splitLeadingEmoji, type PageMeta } from "@cnotes/shared"
import { SmilePlus } from "lucide-react"
import { useCallback, useRef, useState } from "react"
import { iconLabel, pageIcon, searchIcons } from "../lib/pageIcons"
import { useDismiss } from "../lib/useDismiss"
import { PageIcon } from "./PageLink"

type IconPatch = Pick<PageMeta, "icon" | "emoji"> & { title?: string }

/** Shows the page's icon, and lets you find, pick or remove it. */
export function IconPicker({
  page,
  onChange,
}: {
  page: PageMeta
  onChange: (patch: IconPatch) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const hasIcon = !!(page.icon || page.emoji)
  const current = pageIcon(page)?.name
  // The oldest pages have an emoji typed in the title.
  const inTitle = splitLeadingEmoji(page.title)
  const groups = searchIcons(query)

  useDismiss(
    open,
    useCallback(() => setOpen(false), []),
    root,
    button,
  )

  const choose = (patch: IconPatch) => {
    onChange(patch)
    setOpen(false)
    button.current?.focus()
  }

  return (
    <div ref={root} className="relative -ml-2">
      <button
        ref={button}
        type="button"
        aria-label={hasIcon ? "Change icon" : "Add icon"}
        title={hasIcon ? "Change icon" : "Add icon"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setQuery("")
          setOpen((v) => !v)
        }}
        className="flex h-11 w-11 items-center justify-center rounded-lg text-2xl hover:bg-surface"
      >
        {hasIcon || current ? (
          <PageIcon page={page} />
        ) : (
          <SmilePlus className="h-6 w-6 text-muted" strokeWidth={1.7} aria-hidden />
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Page icon"
          className="absolute left-0 z-30 mt-1 w-84 max-w-[calc(100vw-1rem)] space-y-2 rounded-xl border border-line bg-surface p-2 shadow-lg"
        >
          {inTitle && (
            <button
              type="button"
              onClick={() => choose({ icon: "", ...inTitle })}
              className="min-h-11 w-full rounded-lg bg-selected px-3 text-left text-sm"
            >
              Use {inTitle.emoji} from the title as icon
            </button>
          )}
          <input
            type="search"
            value={query}
            aria-label="Search icons"
            placeholder="Search icons, in English or Swedish"
            autoComplete="off"
            onChange={(e) => setQuery(e.target.value)}
            className="block min-h-11 w-full rounded-lg border border-line bg-canvas px-3 text-base"
          />
          <div className="max-h-[min(20rem,45dvh)] overflow-y-auto overscroll-contain">
            {groups.map((group) => (
              <section key={group.label} aria-label={group.label}>
                <h3 className="px-1 pt-2 pb-1 text-xs text-muted">{group.label}</h3>
                <div className="grid grid-cols-7">
                  {group.icons.map(({ name, Icon }) => (
                    <button
                      key={name}
                      type="button"
                      aria-label={iconLabel(name)}
                      title={iconLabel(name)}
                      aria-pressed={name === current}
                      onClick={() => choose({ icon: name, emoji: "" })}
                      className={`flex h-11 items-center justify-center rounded-lg hover:bg-selected ${
                        name === current ? "bg-selected text-accent" : ""
                      }`}
                    >
                      <Icon className="h-5.5 w-5.5" strokeWidth={1.7} aria-hidden />
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {groups.length === 0 && (
              <p className="px-1 py-3 text-sm text-muted">No icon found. Try another word.</p>
            )}
          </div>
          {hasIcon && (
            <button
              type="button"
              onClick={() => choose({ icon: "", emoji: "" })}
              className="min-h-11 w-full rounded-lg text-sm hover:bg-selected"
            >
              Remove icon
            </button>
          )}
        </div>
      )}
    </div>
  )
}
