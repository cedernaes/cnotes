// SPDX-License-Identifier: AGPL-3.0-or-later
import crypto from 'node:crypto'
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2'
import type { PublicUser, SessionInfo } from '@cnotes/shared'
import * as OTPAuth from 'otpauth'
import type { DB } from './db'
import { decrypt, encrypt, randomId, sha256 } from './secrets'

export const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000
const SESSION_TOUCH_MS = 60 * 60 * 1000
const CHALLENGE_TTL_MS = 5 * 60 * 1000
const CHALLENGE_MAX_ATTEMPTS = 5
const RECOVERY_CODE_COUNT = 10
const TOTP_PERIOD = 30

// Argon2id (the library default) with OWASP-recommended parameters.
const ARGON_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 }

interface UserRow {
  id: string
  username: string
  display_name: string
  password_hash: string
  totp_secret_enc: string | null
  totp_last_step: number
  created_at: number
}

interface SessionRow {
  id: string
  user_id: string
  device_name: string
  created_at: number
  last_seen_at: number
  expires_at: number
}

interface Challenge {
  userId: string
  expiresAt: number
  attempts: number
  /** Present while enrolling 2FA: the new, not yet confirmed secret. */
  pendingSecret?: string
}

export interface AuthenticatedSession {
  sessionId: string
  user: PublicUser
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400,
  ) {
    super(message)
  }
}

function toPublic(u: UserRow): PublicUser {
  return { id: u.id, username: u.username, displayName: u.display_name }
}

export class AuthService {
  private challenges = new Map<string, Challenge>()
  private dummyHash: Promise<string>

  constructor(
    private db: DB,
    private secretKey: Buffer,
    private now: () => number = Date.now,
  ) {
    // Verified against when a username doesn't exist, so timing doesn't reveal it.
    this.dummyHash = argonHash(randomId(), ARGON_OPTS)
  }

  userCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
  }

  listUsers(): PublicUser[] {
    return (this.db.prepare('SELECT * FROM users ORDER BY created_at').all() as UserRow[]).map(
      toPublic,
    )
  }

  getUser(id: string): PublicUser | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined
    return row ? toPublic(row) : null
  }

  async createUser(
    username: string,
    displayName: string | undefined,
    password: string,
  ): Promise<PublicUser> {
    const exists = this.db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)
    if (exists) throw new AuthError('That username is taken', 409)
    const user: UserRow = {
      id: randomId(),
      username,
      display_name: displayName?.trim() || username,
      password_hash: await argonHash(password, ARGON_OPTS),
      totp_secret_enc: null,
      totp_last_step: 0,
      created_at: this.now(),
    }
    this.db
      .prepare(
        `INSERT INTO users (id, username, display_name, password_hash, totp_secret_enc, totp_last_step, created_at)
         VALUES (@id, @username, @display_name, @password_hash, @totp_secret_enc, @totp_last_step, @created_at)`,
      )
      .run(user)
    return toPublic(user)
  }

  async changePassword(userId: string, current: string, next: string): Promise<void> {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
      UserRow | undefined
    if (!row || !(await argonVerify(row.password_hash, current))) {
      throw new AuthError('Current password is wrong', 403)
    }
    this.db
      .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .run(await argonHash(next, ARGON_OPTS), userId)
  }

  /** Checks a password only (dev mode, where there is no second step). */
  async verifyPassword(username: string, password: string): Promise<PublicUser> {
    const row = this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
      UserRow | undefined
    const ok = row
      ? await argonVerify(row.password_hash, password)
      : (await argonVerify(await this.dummyHash, password), false)
    if (!row || !ok) throw new AuthError('Wrong username or password', 401)
    return toPublic(row)
  }

  /** Step 1: password. Returns the next step: enter a code, or enroll 2FA first. */
  async startLogin(
    username: string,
    password: string,
  ): Promise<
    | { step: 'totp'; challenge: string }
    | { step: 'enroll'; challenge: string; secret: string; otpauthUrl: string }
  > {
    const row = this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
      UserRow | undefined
    const ok = row
      ? await argonVerify(row.password_hash, password)
      : (await argonVerify(await this.dummyHash, password), false)
    if (!row || !ok) throw new AuthError('Wrong username or password', 401)

    this.pruneChallenges()
    const challenge = randomId(24)
    if (row.totp_secret_enc) {
      this.challenges.set(challenge, {
        userId: row.id,
        expiresAt: this.now() + CHALLENGE_TTL_MS,
        attempts: 0,
      })
      return { step: 'totp', challenge }
    }
    const secret = new OTPAuth.Secret({ size: 20 }).base32
    this.challenges.set(challenge, {
      userId: row.id,
      expiresAt: this.now() + CHALLENGE_TTL_MS,
      attempts: 0,
      pendingSecret: secret,
    })
    return {
      step: 'enroll',
      challenge,
      secret,
      otpauthUrl: this.totp(row.username, secret).toString(),
    }
  }

  /** Step 2 (first login): confirm the authenticator app works. Returns recovery codes. */
  completeEnrollment(
    challengeId: string,
    code: string,
  ): { userId: string; recoveryCodes: string[] } {
    const challenge = this.useChallenge(challengeId)
    if (!challenge.pendingSecret) throw new AuthError('Two-factor is already set up', 400)
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(challenge.userId) as UserRow
    const step = this.matchTotp(row.username, challenge.pendingSecret, code, 0)
    if (step === null) throw new AuthError('That code is not valid', 401)

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, () => newRecoveryCode())
    this.db.transaction(() => {
      this.db
        .prepare('UPDATE users SET totp_secret_enc = ?, totp_last_step = ? WHERE id = ?')
        .run(encrypt(this.secretKey, challenge.pendingSecret!), step, row.id)
      this.db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(row.id)
      const insert = this.db.prepare(
        'INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)',
      )
      for (const c of recoveryCodes) insert.run(row.id, sha256(normalizeRecovery(c)))
    })()
    this.challenges.delete(challengeId)
    return { userId: row.id, recoveryCodes }
  }

  /** Step 2: a code from the authenticator app, or a one-time recovery code. */
  verifyCode(challengeId: string, code: string): { userId: string } {
    const challenge = this.useChallenge(challengeId)
    if (challenge.pendingSecret) throw new AuthError('Two-factor is not set up yet', 400)
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(challenge.userId) as UserRow
    const secret = decrypt(this.secretKey, row.totp_secret_enc!)

    const step = this.matchTotp(row.username, secret, code, row.totp_last_step)
    if (step !== null) {
      this.db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').run(step, row.id)
      this.challenges.delete(challengeId)
      return { userId: row.id }
    }
    const used = this.db
      .prepare(
        'UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL',
      )
      .run(this.now(), row.id, sha256(normalizeRecovery(code)))
    if (used.changes === 1) {
      this.challenges.delete(challengeId)
      return { userId: row.id }
    }
    throw new AuthError('That code is not valid', 401)
  }

  remainingRecoveryCodes(userId: string): number {
    return (
      this.db
        .prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL')
        .get(userId) as { n: number }
    ).n
  }

  createSession(userId: string, deviceName: string): { token: string; sessionId: string } {
    const token = crypto.randomBytes(32).toString('base64url')
    const sessionId = randomId()
    const now = this.now()
    this.db
      .prepare(
        `INSERT INTO sessions (id, token_hash, user_id, device_name, created_at, last_seen_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionId,
        sha256(token),
        userId,
        deviceName.slice(0, 100),
        now,
        now,
        now + SESSION_TTL_MS,
      )
    return { token, sessionId }
  }

  /** Validates a session token and slides its expiry. */
  validateSession(token: string | undefined): AuthenticatedSession | null {
    if (!token || token.length > 200) return null
    const row = this.db
      .prepare(
        `SELECT s.*, u.username, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`,
      )
      .get(sha256(token)) as (SessionRow & { username: string; display_name: string }) | undefined
    const now = this.now()
    if (!row) return null
    if (row.expires_at <= now) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id)
      return null
    }
    if (now - row.last_seen_at > SESSION_TOUCH_MS) {
      this.db
        .prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?')
        .run(now, now + SESSION_TTL_MS, row.id)
    }
    return {
      sessionId: row.id,
      user: { id: row.user_id, username: row.username, displayName: row.display_name },
    }
  }

  listSessions(userId: string, currentSessionId: string): SessionInfo[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC',
      )
      .all(userId, this.now()) as SessionRow[]
    return rows.map((r) => ({
      id: r.id,
      deviceName: r.device_name,
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      current: r.id === currentSessionId,
    }))
  }

  revokeSession(userId: string, sessionId: string): boolean {
    return (
      this.db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(sessionId, userId)
        .changes > 0
    )
  }

  private totp(username: string, secret: string): OTPAuth.TOTP {
    return new OTPAuth.TOTP({
      issuer: 'Cnotes',
      label: username,
      algorithm: 'SHA1',
      digits: 6,
      period: TOTP_PERIOD,
      secret: OTPAuth.Secret.fromBase32(secret),
    })
  }

  /** Returns the matched time step, rejecting steps at or before `lastStep` (replay). */
  private matchTotp(
    username: string,
    secret: string,
    code: string,
    lastStep: number,
  ): number | null {
    const token = code.replace(/\s/g, '')
    if (!/^\d{6}$/.test(token)) return null
    const now = this.now()
    const delta = this.totp(username, secret).validate({ token, timestamp: now, window: 1 })
    if (delta === null) return null
    const step = Math.floor(now / 1000 / TOTP_PERIOD) + delta
    return step > lastStep ? step : null
  }

  private useChallenge(id: string): Challenge {
    const c = this.challenges.get(id)
    if (!c || c.expiresAt <= this.now()) {
      this.challenges.delete(id)
      throw new AuthError('Sign-in expired, please start again', 401)
    }
    c.attempts++
    if (c.attempts > CHALLENGE_MAX_ATTEMPTS) {
      this.challenges.delete(id)
      throw new AuthError('Too many attempts, please start again', 429)
    }
    return c
  }

  private pruneChallenges() {
    const now = this.now()
    for (const [id, c] of this.challenges) if (c.expiresAt <= now) this.challenges.delete(id)
  }
}

const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

function newRecoveryCode(): string {
  const bytes = crypto.randomBytes(10)
  const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length])
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`
}

function normalizeRecovery(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** A readable device name from the User-Agent, e.g. "iPhone · Safari". */
export function deviceNameFromUserAgent(ua: string | undefined): string {
  if (!ua) return 'Unknown device'
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac OS X/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'Unknown'
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /CriOS|Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser'
  return `${os} · ${browser}`
}
