// Page emojis are free text typed or picked by people, so find whole emojis
// (including skin tones, flags and joined ones like 👨‍👩‍👧) by grapheme.
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u

function graphemes(text: string): string[] {
  return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)].map(
    (s) => s.segment,
  )
}

/** The first emoji in the text, or null. */
export function firstEmoji(text: string): string | null {
  return graphemes(text).find((g) => EMOJI_RE.test(g)) ?? null
}

/** Splits "🛒 Shopping" into its emoji and the rest; null if it doesn't start with one. */
export function splitLeadingEmoji(title: string): { emoji: string; title: string } | null {
  const trimmed = title.trimStart()
  const first = graphemes(trimmed)[0]
  if (!first || !EMOJI_RE.test(first)) return null
  return { emoji: first, title: trimmed.slice(first.length).trimStart() }
}
