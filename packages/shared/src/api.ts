// SPDX-License-Identifier: AGPL-3.0-or-later
// JSON shapes of the HTTP API, shared by server (validation) and web app.
import { Type, type Static } from '@sinclair/typebox'

export const HealthResponse = Type.Object({
  status: Type.Literal('ok'),
  version: Type.String(),
})
export type HealthResponse = Static<typeof HealthResponse>

export const Username = Type.String({ minLength: 2, maxLength: 32, pattern: '^[a-zA-Z0-9._-]+$' })
// No password rules: the household decides. The cap only protects the server.
export const Password = Type.String({ minLength: 1, maxLength: 256 })
export const DisplayName = Type.String({ minLength: 1, maxLength: 64 })
export const TotpCode = Type.String({ minLength: 6, maxLength: 32 })

export const PublicUser = Type.Object({
  id: Type.String(),
  username: Type.String(),
  displayName: Type.String(),
})
export type PublicUser = Static<typeof PublicUser>

export const AuthState = Type.Object({
  setupRequired: Type.Boolean(),
  /** False in dev mode, where the first account can be created without the token. */
  setupTokenRequired: Type.Boolean(),
  user: Type.Union([PublicUser, Type.Null()]),
})
export type AuthState = Static<typeof AuthState>

export const SetupRequest = Type.Object({
  setupToken: Type.Optional(Type.String({ maxLength: 200 })),
  username: Username,
  displayName: Type.Optional(DisplayName),
  password: Password,
})
export type SetupRequest = Static<typeof SetupRequest>

export const LoginRequest = Type.Object({
  username: Type.String({ maxLength: 64 }),
  password: Type.String({ maxLength: 256 }),
})
export type LoginRequest = Static<typeof LoginRequest>

export const LoginResponse = Type.Union([
  Type.Object({ step: Type.Literal('totp'), challenge: Type.String() }),
  Type.Object({
    step: Type.Literal('enroll'),
    challenge: Type.String(),
    secret: Type.String(),
    otpauthUrl: Type.String(),
  }),
  // Dev mode: signed in right away, no two-factor.
  Type.Object({ step: Type.Literal('done'), user: PublicUser }),
])
export type LoginResponse = Static<typeof LoginResponse>

export const CodeRequest = Type.Object({
  challenge: Type.String({ maxLength: 200 }),
  code: TotpCode,
})
export type CodeRequest = Static<typeof CodeRequest>

export const SessionResponse = Type.Object({
  user: PublicUser,
  recoveryCodes: Type.Optional(Type.Array(Type.String())),
})
export type SessionResponse = Static<typeof SessionResponse>

export const SessionInfo = Type.Object({
  id: Type.String(),
  deviceName: Type.String(),
  createdAt: Type.Number(),
  lastSeenAt: Type.Number(),
  current: Type.Boolean(),
})
export type SessionInfo = Static<typeof SessionInfo>

export const CreateUserRequest = Type.Object({
  username: Username,
  displayName: Type.Optional(DisplayName),
  password: Password,
})
export type CreateUserRequest = Static<typeof CreateUserRequest>

export const ChangePasswordRequest = Type.Object({
  currentPassword: Type.String({ maxLength: 256 }),
  newPassword: Password,
})
export type ChangePasswordRequest = Static<typeof ChangePasswordRequest>

export const Attachment = Type.Object({
  id: Type.String(),
  filename: Type.String(),
  mime: Type.String(),
  size: Type.Number(),
  isImage: Type.Boolean(),
  width: Type.Optional(Type.Number()),
  height: Type.Optional(Type.Number()),
})
export type Attachment = Static<typeof Attachment>

export const SearchHit = Type.Object({
  pageId: Type.String(),
  title: Type.String(),
  snippet: Type.String(),
})
export type SearchHit = Static<typeof SearchHit>

export const SearchResponse = Type.Object({ hits: Type.Array(SearchHit) })
export type SearchResponse = Static<typeof SearchResponse>

export const ApiError = Type.Object({ error: Type.String() })
export type ApiError = Static<typeof ApiError>
