// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PublicUser } from '@cnotes/shared'
import { useEffect, useState } from 'react'
import { api } from './api'

const KEY = 'cnotes:users'

function cached(): PublicUser[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as PublicUser[]
  } catch {
    return []
  }
}

/** Household members, cached on the device for offline use. */
export function useUsers(): PublicUser[] {
  const [users, setUsers] = useState<PublicUser[]>(cached)
  useEffect(() => {
    api<PublicUser[]>('/auth/users')
      .then((list) => {
        setUsers(list)
        try {
          localStorage.setItem(KEY, JSON.stringify(list))
        } catch {
          /* ignore */
        }
      })
      .catch(() => undefined)
  }, [])
  return users
}
