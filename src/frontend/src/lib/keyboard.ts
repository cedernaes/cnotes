import { useEffect, useState } from "react"

/** An on-screen keyboard takes at least this much height; showing a browser toolbar takes less. */
const KEYBOARD_MIN_HEIGHT = 150

/**
 * Closing the on-screen keyboard with Android's back gesture or the keyboard's hide key leaves
 * the text field focused: its cursor keeps blinking, and other people keep seeing your caret.
 * This blurs the field when the keyboard goes away, as iOS does when you tap Done.
 *
 * The keyboard shrinks the visual viewport, so it counts as open while the viewport is well
 * below the tallest height seen at the current width.
 */
export function useBlurOnKeyboardClose() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    // Unscaled, so that pinch-zooming doesn't look like the keyboard opening or closing.
    const size = () => ({ width: vv.width * vv.scale, height: vv.height * vv.scale })
    let { width, height: fullHeight } = size()
    let keyboardOpen = false
    const onResize = () => {
      const now = size()
      if (Math.abs(now.width - width) > 1) {
        // Rotated: start over.
        width = now.width
        fullHeight = now.height
        keyboardOpen = false
        return
      }
      fullHeight = Math.max(fullHeight, now.height)
      const open = fullHeight - now.height >= KEYBOARD_MIN_HEIGHT
      if (keyboardOpen && !open) blurTextField()
      keyboardOpen = open
    }
    vv.addEventListener("resize", onResize)
    return () => vv.removeEventListener("resize", onResize)
  }, [])
}

function blurTextField() {
  const el = document.activeElement
  if (isTextField(el)) {
    el.blur()
    // Safari keeps showing the cursor otherwise (TipTap's blur command does this too). The
    // editor keeps its own selection, so nothing is lost.
    window.getSelection()?.removeAllRanges()
  }
}

function isTextField(el: EventTarget | null): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    (el.isContentEditable || el.matches("textarea, input:not([type=checkbox], [type=file])"))
  )
}

/** True while a text field has focus, which on a phone means the keyboard is showing. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(() => isTextField(document.activeElement))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onFocusIn = (e: FocusEvent) => {
      clearTimeout(timer)
      setTyping(isTextField(e.target))
    }
    // Wait a little: focus may be moving to another field, and a tap that takes focus away
    // shouldn't have something new appear under the finger before it lands.
    const onFocusOut = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setTyping(isTextField(document.activeElement)), 150)
    }
    document.addEventListener("focusin", onFocusIn)
    document.addEventListener("focusout", onFocusOut)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("focusin", onFocusIn)
      document.removeEventListener("focusout", onFocusOut)
    }
  }, [])
  return typing
}
