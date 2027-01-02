/** What a page is for. Decides what it starts with and which buttons it has. */
export const PAGE_TYPES = ["text", "todo", "recipe"] as const
export type PageType = (typeof PAGE_TYPES)[number]

/** Pages from before there were types, and types from a newer version of the app, are text. */
export function toPageType(value: unknown): PageType {
  return PAGE_TYPES.find((t) => t === value) ?? "text"
}

/** What a checklist in a recipe holds. Stored as the `kind` of the list; other checklists have none. */
export type RecipeListKind = "ingredients" | "steps"
