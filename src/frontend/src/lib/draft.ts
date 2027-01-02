import type { PageMeta } from "@cnotes/shared"
import { useParams, useSearch } from "@tanstack/react-router"
import { useMemo } from "react"
import { useWorkspaceReady } from "./workspace"

/** The open page, if it's a new one without a name yet. It isn't in the workspace until it has one. */
export function useDraft(pages: PageMeta[]): PageMeta | null {
  const { pageId } = useParams({ strict: false })
  const { new: isNew, parent } = useSearch({ strict: false })
  const ready = useWorkspaceReady()
  const isDraft = !!pageId && !!isNew && ready && !pages.some((p) => p.id === pageId)
  return useMemo(
    () =>
      isDraft
        ? {
            id: pageId,
            type: "text",
            title: "",
            icon: "",
            emoji: "",
            parentId: parent ?? null,
            // After every real order string: saving the page puts it last too.
            order: "~",
            archived: false,
            archivedAt: 0,
            createdAt: 0,
            createdBy: "",
            updatedAt: 0,
            updatedBy: "",
            openTasks: 0,
            progress: null,
          }
        : null,
    [isDraft, pageId, parent],
  )
}
