// SPDX-License-Identifier: AGPL-3.0-or-later
import { useNavigate } from '@tanstack/react-router'
import { useUser } from './auth'
import { createPage } from './workspace'

export function useCreatePage() {
  const user = useUser()
  const navigate = useNavigate()
  return (parentId: string | null = null) => {
    const id = createPage({ parentId, userId: user.id })
    void navigate({ to: '/p/$pageId', params: { pageId: id }, search: { new: true } })
  }
}
