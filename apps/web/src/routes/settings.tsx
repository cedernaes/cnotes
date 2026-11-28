// SPDX-License-Identifier: AGPL-3.0-or-later
import { DEFAULT_SOURCE_URL, type PublicUser, type SessionInfo } from '@cnotes/shared'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Card, ErrorText, Field, formatRelative, SectionTitle } from '../components/ui'
import { api } from '../lib/api'
import { useAuth, useUser } from '../lib/auth'

export const Route = createFileRoute('/settings')({
  component: Settings,
})

function Settings() {
  const user = useUser()
  const { signOut } = useAuth()
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-stone-500">
          Signed in as {user.displayName} ({user.username})
        </p>
      </div>
      <Members />
      <Sessions />
      <ChangePassword />
      <section className="space-y-2">
        <SectionTitle>Your data</SectionTitle>
        <p className="text-sm text-stone-600 dark:text-stone-300">
          Download every page as Markdown files, with photos and attachments, in a zip file.
        </p>
        <a
          href="/api/export"
          download
          className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 px-4 text-sm font-medium dark:border-stone-600"
        >
          Export everything
        </a>
      </section>
      <section className="space-y-2">
        <SectionTitle>About</SectionTitle>
        <p className="text-sm">
          <Link to="/about" className="underline">
            About Cnotes
          </Link>{' '}
          ·{' '}
          <a href={DEFAULT_SOURCE_URL} className="underline" target="_blank" rel="noreferrer">
            Source code
          </a>
        </p>
      </section>
      <Button variant="secondary" onClick={() => void signOut()} className="w-full">
        Sign out on this device
      </Button>
    </div>
  )
}

function useOnlineData<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    api<T>(path)
      .then((d) => {
        setData(d)
        setError('')
      })
      .catch(() => setError('Needs a connection to the server.'))
  }, [path])
  useEffect(reload, [reload])
  return { data, error, reload }
}

function Members() {
  const { data: users, error, reload } = useOnlineData<PublicUser[]>('/auth/users')
  const [adding, setAdding] = useState(false)
  const [formError, setFormError] = useState('')
  const [added, setAdded] = useState('')

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setFormError('')
    api<PublicUser>('/auth/users', {
      method: 'POST',
      json: {
        displayName: String(f.get('displayName')).trim(),
        username: String(f.get('username')).trim(),
        password: String(f.get('password')),
      },
    })
      .then((u) => {
        setAdded(u.username)
        setAdding(false)
        reload()
      })
      .catch((err: Error) => setFormError(err.message))
  }

  return (
    <section className="space-y-2">
      <SectionTitle>Household</SectionTitle>
      <ErrorText>{error}</ErrorText>
      <ul className="space-y-1">
        {users?.map((u) => (
          <li key={u.id} className="text-sm">
            {u.displayName} <span className="text-stone-500">({u.username})</span>
          </li>
        ))}
      </ul>
      {added && (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">
          Added {added}. They sign in with that password and set up two-factor on their phone.
        </p>
      )}
      {adding ? (
        <Card>
          <form onSubmit={onSubmit} className="space-y-3">
            <Field label="Name" name="displayName" required />
            <Field
              label="Username"
              name="username"
              required
              autoCapitalize="none"
              pattern="[a-zA-Z0-9._\-]{2,32}"
            />
            <Field
              label="Temporary password"
              name="password"
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              hint="At least 10 characters. They can change it later."
            />
            <ErrorText>{formError}</ErrorText>
            <div className="flex gap-2">
              <Button type="submit">Add person</Button>
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Button variant="secondary" onClick={() => setAdding(true)}>
          Add a person
        </Button>
      )}
    </section>
  )
}

function Sessions() {
  const { data: sessions, error, reload } = useOnlineData<SessionInfo[]>('/auth/sessions')
  const { refresh } = useAuth()
  return (
    <section className="space-y-2">
      <SectionTitle>Signed-in devices</SectionTitle>
      <ErrorText>{error}</ErrorText>
      <ul className="space-y-2">
        {sessions?.map((s) => (
          <li key={s.id} className="flex items-center gap-3 text-sm">
            <span className="flex-1">
              {s.deviceName}
              {s.current && (
                <span className="ml-2 text-xs text-emerald-700 dark:text-emerald-400">
                  This device
                </span>
              )}
              <span className="block text-xs text-stone-500">
                Last used {formatRelative(s.lastSeenAt)}
              </span>
            </span>
            <Button
              variant="ghost"
              onClick={() =>
                void api(`/auth/sessions/${s.id}`, { method: 'DELETE' }).then(() =>
                  s.current ? refresh() : reload(),
                )
              }
            >
              Sign out
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  if (!open) {
    return (
      <section className="space-y-2">
        <SectionTitle>Password</SectionTitle>
        {done && (
          <p className="text-sm text-emerald-700 dark:text-emerald-400">Password changed.</p>
        )}
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Change password
        </Button>
      </section>
    )
  }
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    if (f.get('newPassword') !== f.get('confirm')) return setError('The new passwords do not match')
    api('/auth/password', {
      method: 'POST',
      json: {
        currentPassword: String(f.get('currentPassword')),
        newPassword: String(f.get('newPassword')),
      },
    })
      .then(() => {
        setDone(true)
        setOpen(false)
      })
      .catch((err: Error) => setError(err.message))
  }
  return (
    <section className="space-y-2">
      <SectionTitle>Password</SectionTitle>
      <Card>
        <form onSubmit={onSubmit} className="space-y-3">
          <Field
            label="Current password"
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
          />
          <Field
            label="New password"
            name="newPassword"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
          />
          <Field
            label="Repeat new password"
            name="confirm"
            type="password"
            required
            autoComplete="new-password"
          />
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <Button type="submit">Save</Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </section>
  )
}
