// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AuthState, PublicUser } from '@cnotes/shared'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { api, isNetworkError } from './api'
import { sync } from './sync'
import { resetWorkspace } from './workspace'

const USER_KEY = 'cnotes:user'

export type AuthStatus =
  | { kind: 'loading' }
  | { kind: 'setup'; tokenRequired: boolean }
  | { kind: 'signedOut' }
  | { kind: 'signedIn'; user: PublicUser; offline: boolean }

interface AuthContextValue {
  status: AuthStatus
  signedIn: (user: PublicUser) => void
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function cachedUser(): PublicUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as PublicUser) : null
  } catch {
    return null
  }
}

function cacheUser(user: PublicUser | null) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_KEY)
  } catch {
    /* storage unavailable */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>({ kind: 'loading' })

  const refresh = useCallback(async () => {
    try {
      const state = await api<AuthState>('/auth/state')
      if (state.user) {
        cacheUser(state.user)
        setStatus({ kind: 'signedIn', user: state.user, offline: false })
      } else {
        const hadUser = cachedUser()
        cacheUser(null)
        if (hadUser) {
          await sync.reset()
          resetWorkspace()
        }
        setStatus(
          state.setupRequired
            ? { kind: 'setup', tokenRequired: state.setupTokenRequired }
            : { kind: 'signedOut' },
        )
      }
    } catch (err) {
      // Offline: keep working with what is stored on this device.
      const user = cachedUser()
      if (isNetworkError(err) && user) setStatus({ kind: 'signedIn', user, offline: true })
      else setStatus({ kind: 'signedOut' })
    }
  }, [])

  useEffect(() => {
    // Loads the auth state once on start; state is set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh()
    sync.onSessionEnded = () => void refresh()
    const onOnline = () => void refresh()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [refresh])

  const signedIn = useCallback((user: PublicUser) => {
    cacheUser(user)
    sync.reconnect()
    setStatus({ kind: 'signedIn', user, offline: false })
  }, [])

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined)
    cacheUser(null)
    await sync.reset()
    resetWorkspace()
    setStatus({ kind: 'signedOut' })
  }, [])

  const value = useMemo(
    () => ({ status, signedIn, signOut, refresh }),
    [status, signedIn, signOut, refresh],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}

/** The signed-in user. Only use inside the signed-in part of the app. */
export function useUser(): PublicUser {
  const { status } = useAuth()
  if (status.kind !== 'signedIn') throw new Error('Not signed in')
  return status.user
}
