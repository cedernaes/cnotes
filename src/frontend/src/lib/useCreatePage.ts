import { useNavigate } from "@tanstack/react-router"
import { newId } from "./ids"

/** Opens an empty page. It's saved once it has a name. */
export function useCreatePage() {
  const navigate = useNavigate()
  return (parentId: string | null = null) => {
    void navigate({
      to: "/p/$pageId",
      params: { pageId: newId() },
      search: { new: true, parent: parentId ?? undefined },
    })
  }
}
