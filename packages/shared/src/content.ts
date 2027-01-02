// Reads page content (a Yjs XmlFragment written by TipTap through
// y-prosemirror) without a browser: plain text for search, open task
// counts, attachment references and Markdown export.
import * as Y from "yjs"
import { timerLabel } from "./duration"

type Node = Y.XmlElement | Y.XmlText | Y.XmlHook

interface DeltaOp {
  insert?: unknown
  attributes?: Record<string, unknown>
}

function children(el: Y.XmlElement | Y.XmlFragment): Node[] {
  return el.toArray() as Node[]
}

function isTrue(v: unknown): boolean {
  return v === true || v === "true"
}

function inlineText(el: Y.XmlElement | Y.XmlFragment): string {
  let out = ""
  for (const c of children(el)) {
    if (c instanceof Y.XmlText) out += textOf(c)
    else if (c instanceof Y.XmlElement) {
      if (c.nodeName === "hardBreak") out += "\n"
      else if (c.nodeName === "timer") out += timerText(c)
      else out += inlineText(c)
    }
  }
  return out
}

function timerText(el: Y.XmlElement): string {
  return timerLabel(String(el.getAttribute("name") ?? ""), Number(el.getAttribute("ms")) || 0)
}

/** Plain text of the page, one line per block. */
export function contentToText(fragment: Y.XmlFragment): string {
  const lines: string[] = []
  const walk = (el: Y.XmlElement | Y.XmlFragment) => {
    for (const c of children(el)) {
      if (c instanceof Y.XmlText) {
        lines.push(textOf(c))
      } else if (c instanceof Y.XmlElement) {
        if (c.nodeName === "paragraph" || c.nodeName === "heading" || c.nodeName === "codeBlock") {
          lines.push(inlineText(c))
        } else if (c.nodeName === "fileAttachment") {
          lines.push(String(c.getAttribute("filename") ?? ""))
        } else if (c.nodeName === "image") {
          const alt = c.getAttribute("alt")
          if (alt) lines.push(String(alt))
        } else {
          walk(c)
        }
      }
    }
  }
  walk(fragment)
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n")
}

function textOf(t: Y.XmlText): string {
  return (t.toDelta() as DeltaOp[])
    .map((op) => (typeof op.insert === "string" ? op.insert : ""))
    .join("")
}

export function countTasks(fragment: Y.XmlFragment): { open: number; done: number } {
  let open = 0
  let done = 0
  const walk = (el: Y.XmlElement | Y.XmlFragment) => {
    for (const c of children(el)) {
      if (c instanceof Y.XmlElement) {
        // Empty items (the blank line after the last one) don't count.
        if (c.nodeName === "taskItem" && contentToText(c as unknown as Y.XmlFragment).trim()) {
          if (isTrue(c.getAttribute("checked"))) done++
          else open++
        }
        walk(c)
      }
    }
  }
  walk(fragment)
  return { open, done }
}

export interface RecipeProgress {
  steps: number
  stepsDone: number
  ingredients: number
  ingredientsDone: number
}

/** How far along a recipe is, over all its ingredient and step lists. */
export function recipeProgress(fragment: Y.XmlFragment): RecipeProgress {
  const progress = { steps: 0, stepsDone: 0, ingredients: 0, ingredientsDone: 0 }
  const walk = (el: Y.XmlElement | Y.XmlFragment) => {
    for (const c of children(el)) {
      if (!(c instanceof Y.XmlElement)) continue
      const kind = c.nodeName === "taskList" ? c.getAttribute("kind") : undefined
      if (kind !== "steps" && kind !== "ingredients") {
        walk(c)
        continue
      }
      const { open, done } = countTasks(c as unknown as Y.XmlFragment)
      progress[kind] += open + done
      progress[`${kind}Done`] += done
    }
  }
  walk(fragment)
  return progress
}

/** True from the first tick until every step is done, or every ingredient if it has no steps. */
export function isCooking(p: RecipeProgress): boolean {
  if (!p.stepsDone && !p.ingredientsDone) return false
  return p.steps ? p.stepsDone < p.steps : p.ingredientsDone < p.ingredients
}

/** Attachment ids referenced by images and file chips. */
export function attachmentIds(fragment: Y.XmlFragment): string[] {
  const ids = new Set<string>()
  const walk = (el: Y.XmlElement | Y.XmlFragment) => {
    for (const c of children(el)) {
      if (c instanceof Y.XmlElement) {
        const id = attachmentIdOf(c)
        if (id) ids.add(id)
        walk(c)
      }
    }
  }
  walk(fragment)
  return [...ids]
}

export const FILE_URL_PREFIX = "/api/files/"

function attachmentIdOf(el: Y.XmlElement): string | null {
  if (el.nodeName === "fileAttachment") {
    const id = el.getAttribute("id")
    return typeof id === "string" ? id : null
  }
  if (el.nodeName === "image") {
    const src = el.getAttribute("src")
    if (typeof src === "string" && src.startsWith(FILE_URL_PREFIX)) {
      return src.slice(FILE_URL_PREFIX.length).split(/[/?#]/)[0] || null
    }
  }
  return null
}

export interface MarkdownOptions {
  /** Maps an attachment id to the link used in the Markdown file. */
  attachmentLink?: (id: string) => string | null
}

const MARK_ORDER = ["code", "bold", "italic", "strike", "underline", "link"] as const

function markName(key: string): string {
  // y-prosemirror suffixes overlapping marks of the same type ("link--x1y2").
  return key.split("--")[0] ?? key
}

function escapeText(s: string): string {
  return s.replace(/([\\`*_[\]<>#|~])/g, "\\$1")
}

function inlineMarkdown(el: Y.XmlElement | Y.XmlFragment, opts: MarkdownOptions): string {
  let out = ""
  for (const c of children(el)) {
    if (c instanceof Y.XmlText) {
      for (const op of c.toDelta() as DeltaOp[]) {
        if (typeof op.insert !== "string") continue
        const marks = new Map<string, unknown>()
        for (const [k, v] of Object.entries(op.attributes ?? {})) marks.set(markName(k), v)
        let text = marks.has("code") ? op.insert : escapeText(op.insert)
        // Keep whitespace outside the markers so "**a **b" stays valid.
        const lead = text.match(/^\s*/)?.[0] ?? ""
        const trail = text.match(/\s*$/)?.[0] ?? ""
        text = text.slice(lead.length, text.length - trail.length)
        if (text) {
          for (const m of MARK_ORDER) {
            if (!marks.has(m)) continue
            if (m === "code") text = "`" + text + "`"
            else if (m === "bold") text = `**${text}**`
            else if (m === "italic") text = `*${text}*`
            else if (m === "strike") text = `~~${text}~~`
            else if (m === "link") {
              const href = (marks.get("link") as { href?: string } | undefined)?.href
              if (href) text = `[${text}](${href})`
            }
          }
        }
        out += lead + text + trail
      }
    } else if (c instanceof Y.XmlElement) {
      if (c.nodeName === "hardBreak") out += "  \n"
      else if (c.nodeName === "timer") out += `(⏲ ${escapeText(timerText(c))})`
      else if (c.nodeName === "image") out += imageMarkdown(c, opts)
      else out += inlineMarkdown(c, opts)
    }
  }
  return out
}

function imageMarkdown(el: Y.XmlElement, opts: MarkdownOptions): string {
  const src = String(el.getAttribute("src") ?? "")
  const alt = String(el.getAttribute("alt") ?? "")
  const id = attachmentIdOf(el)
  const link = id ? (opts.attachmentLink?.(id) ?? src) : src
  return `![${escapeText(alt)}](${encodeURI(link)})`
}

function indent(text: string, prefix: string): string {
  return text
    .split("\n")
    .map((l, i) => (i === 0 ? l : l ? prefix + l : l))
    .join("\n")
}

function blocksMarkdown(el: Y.XmlElement | Y.XmlFragment, opts: MarkdownOptions): string[] {
  const out: string[] = []
  for (const c of children(el)) {
    if (c instanceof Y.XmlText) {
      out.push(escapeText(textOf(c)))
      continue
    }
    if (!(c instanceof Y.XmlElement)) continue
    switch (c.nodeName) {
      case "paragraph":
        out.push(inlineMarkdown(c, opts))
        break
      case "heading": {
        const level = Math.min(6, Math.max(1, Number(c.getAttribute("level") ?? 1)))
        out.push(`${"#".repeat(level)} ${inlineMarkdown(c, opts)}`)
        break
      }
      case "blockquote":
        out.push(
          blocksMarkdown(c, opts)
            .join("\n\n")
            .split("\n")
            .map((l) => (l ? `> ${l}` : ">"))
            .join("\n"),
        )
        break
      case "codeBlock": {
        const lang = c.getAttribute("language")
        out.push("```" + (typeof lang === "string" ? lang : "") + "\n" + inlineText(c) + "\n```")
        break
      }
      case "horizontalRule":
        out.push("---")
        break
      case "image":
        out.push(imageMarkdown(c, opts))
        break
      case "fileAttachment": {
        const id = attachmentIdOf(c)
        const name = String(c.getAttribute("filename") ?? "file")
        const link = (id && opts.attachmentLink?.(id)) ?? `${FILE_URL_PREFIX}${id ?? ""}`
        out.push(`[${escapeText(name)}](${encodeURI(link)})`)
        break
      }
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const start = Number(c.getAttribute("start") ?? 1) || 1
        const items: string[] = []
        children(c).forEach((item, i) => {
          if (!(item instanceof Y.XmlElement)) return
          let marker = "- "
          if (c.nodeName === "orderedList") marker = `${start + i}. `
          if (item.nodeName === "taskItem") {
            marker = isTrue(item.getAttribute("checked")) ? "- [x] " : "- [ ] "
          }
          const body = blocksMarkdown(item, opts).join("\n\n")
          items.push(marker + indent(body, " ".repeat(marker.length)))
        })
        out.push(items.join("\n"))
        break
      }
      default:
        out.push(...blocksMarkdown(c, opts))
    }
  }
  return out
}

export function contentToMarkdown(fragment: Y.XmlFragment, opts: MarkdownOptions = {}): string {
  const md = blocksMarkdown(fragment, opts).join("\n\n").trim()
  return md ? md + "\n" : ""
}
