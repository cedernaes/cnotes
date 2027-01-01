import { useEffect, useRef, useState } from "react"
import { Button, Field } from "./ui"

/** Shown when you leave a new page that has content but no name. */
export function UnsavedPageDialog({
  onSave,
  onDiscard,
  onStay,
}: {
  onSave: (title: string) => void
  onDiscard: () => void
  onStay: () => void
}) {
  const [title, setTitle] = useState("")
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="unsaved-page"
      // Escape, and Android's back gesture.
      onCancel={(e) => {
        e.preventDefault()
        onStay()
      }}
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-4 text-ink backdrop:bg-black/60"
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (title.trim()) onSave(title.trim())
        }}
      >
        <h2 id="unsaved-page" className="font-semibold">
          This page isn’t saved
        </h2>
        <Field
          label="Give it a name to save it"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoComplete="off"
          autoFocus
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!title.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={onStay}>
            Keep editing
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="ml-auto text-red-300"
            onClick={onDiscard}
          >
            Discard
          </Button>
        </div>
      </form>
    </dialog>
  )
}
