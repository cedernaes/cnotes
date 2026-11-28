// SPDX-License-Identifier: AGPL-3.0-or-later
import { APP_NAME, type LoginResponse, type PublicUser, type SessionResponse } from '@cnotes/shared'
import QRCode from 'qrcode'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Button, Card, ErrorText, Field } from './ui'

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-4">
      <div className="text-center">
        <img src="/icon.svg" alt="" className="mx-auto mb-3 h-14 w-14" />
        <h1 className="text-2xl font-semibold">{title}</h1>
      </div>
      {children}
    </div>
  )
}

function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

export function SetupScreen() {
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null)
  const { busy, error, run } = useSubmit()

  if (created) return <LoginScreen initial={created} />

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const password = String(f.get('password'))
    void run(async () => {
      if (password !== String(f.get('confirm'))) throw new Error('The passwords do not match')
      const username = String(f.get('username')).trim()
      await api<PublicUser>('/auth/setup', {
        method: 'POST',
        json: {
          setupToken: String(f.get('setupToken')).trim(),
          username,
          displayName: String(f.get('displayName')).trim(),
          password,
        },
      })
      setCreated({ username, password })
    })
  }

  return (
    <Shell title={`Welcome to ${APP_NAME}`}>
      <p className="text-center text-sm text-stone-600 dark:text-stone-300">
        Create the first account. You can add the rest of the household afterwards.
      </p>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Setup token"
          name="setupToken"
          required
          autoComplete="off"
          hint="Printed in the server log when Cnotes starts (docker compose logs cnotes)."
        />
        <Field label="Your name" name="displayName" required autoComplete="name" />
        <Field
          label="Username"
          name="username"
          required
          autoComplete="username"
          autoCapitalize="none"
          pattern="[a-zA-Z0-9._\-]{2,32}"
        />
        <Field
          label="Password"
          name="password"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          hint="At least 10 characters."
        />
        <Field
          label="Repeat password"
          name="confirm"
          type="password"
          required
          autoComplete="new-password"
        />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="w-full">
          Create account
        </Button>
      </form>
    </Shell>
  )
}

type Step =
  | { kind: 'password' }
  | { kind: 'totp'; challenge: string }
  | { kind: 'enroll'; challenge: string; secret: string; otpauthUrl: string }
  | { kind: 'recovery'; user: PublicUser; codes: string[] }

export function LoginScreen({ initial }: { initial?: { username: string; password: string } }) {
  const { signedIn } = useAuth()
  const [step, setStep] = useState<Step>({ kind: 'password' })
  const { busy, error, run } = useSubmit()

  const startLogin = (username: string, password: string) =>
    run(async () => {
      const res = await api<LoginResponse>('/auth/login', {
        method: 'POST',
        json: { username, password },
      })
      setStep(
        res.step === 'totp'
          ? { kind: 'totp', challenge: res.challenge }
          : { kind: 'enroll', ...res },
      )
    })

  useEffect(() => {
    if (initial) void startLogin(initial.username, initial.password)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (step.kind === 'password') {
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      const f = new FormData(e.currentTarget)
      void startLogin(String(f.get('username')).trim(), String(f.get('password')))
    }
    return (
      <Shell title={`Sign in to ${APP_NAME}`}>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field
            label="Username"
            name="username"
            required
            autoComplete="username"
            autoCapitalize="none"
          />
          <Field
            label="Password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy} className="w-full">
            Continue
          </Button>
        </form>
      </Shell>
    )
  }

  if (step.kind === 'totp') {
    const onSubmit = (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault()
      const code = String(new FormData(e.currentTarget).get('code'))
      void run(async () => {
        const res = await api<SessionResponse>('/auth/verify', {
          method: 'POST',
          json: { challenge: step.challenge, code },
        })
        signedIn(res.user)
      })
    }
    return (
      <Shell title="Two-factor code">
        <form onSubmit={onSubmit} className="space-y-4">
          <Field
            label="Code from your authenticator app"
            name="code"
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            hint="Lost your phone? Enter one of your recovery codes instead."
          />
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy} className="w-full">
            Sign in
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => setStep({ kind: 'password' })}
          >
            Back
          </Button>
        </form>
      </Shell>
    )
  }

  if (step.kind === 'enroll') {
    return (
      <Enroll
        step={step}
        busy={busy}
        error={error}
        onSubmit={(code) =>
          run(async () => {
            const res = await api<SessionResponse>('/auth/enroll', {
              method: 'POST',
              json: { challenge: step.challenge, code },
            })
            setStep({ kind: 'recovery', user: res.user, codes: res.recoveryCodes ?? [] })
          })
        }
      />
    )
  }

  return <RecoveryCodes codes={step.codes} onDone={() => signedIn(step.user)} />
}

function Enroll({
  step,
  busy,
  error,
  onSubmit,
}: {
  step: { secret: string; otpauthUrl: string }
  busy: boolean
  error: string
  onSubmit: (code: string) => void
}) {
  const [qr, setQr] = useState('')
  useEffect(() => {
    void QRCode.toDataURL(step.otpauthUrl, { margin: 1, width: 220 }).then(setQr)
  }, [step.otpauthUrl])

  return (
    <Shell title="Set up two-factor">
      <Card className="space-y-3 text-sm">
        <p>
          Cnotes asks for a code from an authenticator app (for example Google Authenticator,
          Microsoft Authenticator, 1Password or the iPhone Passwords app) each time you sign in on a
          new device.
        </p>
        <p>
          On this phone, tap <strong>Open authenticator app</strong>. On a computer, scan the QR
          code with your phone.
        </p>
        {qr && (
          <img
            src={qr}
            alt="QR code for your authenticator app"
            className="mx-auto h-44 w-44 rounded"
          />
        )}
        <a href={step.otpauthUrl} className="block text-center font-medium underline">
          Open authenticator app
        </a>
        <p className="break-all text-center font-mono text-xs text-stone-500">{step.secret}</p>
      </Card>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit(String(new FormData(e.currentTarget).get('code')))
        }}
        className="space-y-4"
      >
        <Field
          label="Enter the 6-digit code the app shows"
          name="code"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
        />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy} className="w-full">
          Confirm
        </Button>
      </form>
    </Shell>
  )
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <Shell title="Save your recovery codes">
      <p className="text-sm text-stone-600 dark:text-stone-300">
        If you lose your phone, each of these codes lets you sign in once instead of a two-factor
        code. Store them somewhere safe, for example in your password manager.
      </p>
      <Card>
        <ul
          data-testid="recovery-codes"
          className="grid grid-cols-2 gap-2 text-center font-mono text-sm"
        >
          {codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </Card>
      <Button
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(codes.join('\n')).then(() => setCopied(true))
        }}
      >
        {copied ? 'Copied' : 'Copy codes'}
      </Button>
      <Button onClick={onDone}>I have saved them</Button>
    </Shell>
  )
}
