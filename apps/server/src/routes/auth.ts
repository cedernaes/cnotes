// SPDX-License-Identifier: AGPL-3.0-or-later
import { Type } from '@sinclair/typebox'
import {
  ApiError,
  AuthState,
  ChangePasswordRequest,
  CodeRequest,
  CreateUserRequest,
  LoginRequest,
  LoginResponse,
  PublicUser,
  SessionInfo,
  SessionResponse,
  SetupRequest,
} from '@cnotes/shared'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { AuthError, type AuthService, deviceNameFromUserAgent, SESSION_TTL_MS } from '../auth'
import type { Config } from '../config'
import { cookieSecure, requireSession, SESSION_COOKIE, sessionFromRequest } from '../http'
import { timingSafeEqualStr } from '../secrets'

export interface AuthRoutesOptions {
  auth: AuthService
  config: Config
  /** Token required to create the first account; null once an account exists. */
  getSetupToken: () => string | null
  /** Called when sessions are revoked, to close their live sync connections. */
  onSessionRevoked: (sessionId: string) => void
}

export async function authRoutes(app: FastifyInstance, opts: AuthRoutesOptions) {
  const { auth, config } = opts
  const strict = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }
  const authed = requireSession(auth)

  function setSessionCookie(req: FastifyRequest, reply: FastifyReply, userId: string) {
    const { token } = auth.createSession(userId, deviceNameFromUserAgent(req.headers['user-agent']))
    reply.setCookie(SESSION_COOKIE, token, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: cookieSecure(config, req),
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    })
  }

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AuthError) return reply.code(err.statusCode).send({ error: err.message })
    throw err
  })

  app.get('/state', { schema: { response: { 200: AuthState } } }, async (req) => {
    const session = sessionFromRequest(auth, req)
    return {
      setupRequired: auth.userCount() === 0,
      setupTokenRequired: !config.devMode,
      user: session?.user ?? null,
    }
  })

  app.post(
    '/setup',
    { ...strict, schema: { body: SetupRequest, response: { 201: PublicUser, 403: ApiError } } },
    async (req, reply) => {
      const body = req.body as SetupRequest
      const token = opts.getSetupToken()
      const tokenOk =
        config.devMode || (!!token && timingSafeEqualStr((body.setupToken ?? '').trim(), token))
      if (auth.userCount() > 0 || !tokenOk) {
        return reply.code(403).send({ error: 'Setup is not available or the setup token is wrong' })
      }
      const user = await auth.createUser(body.username, body.displayName, body.password)
      req.log.info({ username: user.username }, 'first account created')
      return reply.code(201).send(user)
    },
  )

  app.post(
    '/login',
    { ...strict, schema: { body: LoginRequest, response: { 200: LoginResponse } } },
    async (req, reply) => {
      const { username, password } = req.body as LoginRequest
      if (config.devMode) {
        const user = await auth.verifyPassword(username, password)
        setSessionCookie(req, reply, user.id)
        return { step: 'done' as const, user }
      }
      return auth.startLogin(username, password)
    },
  )

  app.post(
    '/enroll',
    { ...strict, schema: { body: CodeRequest, response: { 200: SessionResponse } } },
    async (req, reply) => {
      const { challenge, code } = req.body as CodeRequest
      const { userId, recoveryCodes } = auth.completeEnrollment(challenge, code)
      setSessionCookie(req, reply, userId)
      return { user: auth.getUser(userId)!, recoveryCodes }
    },
  )

  app.post(
    '/verify',
    { ...strict, schema: { body: CodeRequest, response: { 200: SessionResponse } } },
    async (req, reply) => {
      const { challenge, code } = req.body as CodeRequest
      const { userId } = auth.verifyCode(challenge, code)
      setSessionCookie(req, reply, userId)
      return { user: auth.getUser(userId)! }
    },
  )

  app.post('/logout', async (req, reply) => {
    const session = sessionFromRequest(auth, req)
    if (session) {
      auth.revokeSession(session.user.id, session.sessionId)
      opts.onSessionRevoked(session.sessionId)
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' })
    return reply.code(204).send()
  })

  app.get(
    '/sessions',
    { preHandler: authed, schema: { response: { 200: Type.Array(SessionInfo) } } },
    async (req) => auth.listSessions(req.session!.user.id, req.session!.sessionId),
  )

  app.delete<{ Params: { id: string } }>(
    '/sessions/:id',
    { preHandler: authed, schema: { params: Type.Object({ id: Type.String({ maxLength: 64 }) }) } },
    async (req, reply) => {
      if (!auth.revokeSession(req.session!.user.id, req.params.id)) {
        return reply.code(404).send({ error: 'No such session' })
      }
      opts.onSessionRevoked(req.params.id)
      return reply.code(204).send()
    },
  )

  app.post(
    '/password',
    { ...strict, preHandler: authed, schema: { body: ChangePasswordRequest } },
    async (req, reply) => {
      const { currentPassword, newPassword } = req.body as ChangePasswordRequest
      await auth.changePassword(req.session!.user.id, currentPassword, newPassword)
      return reply.code(204).send()
    },
  )

  app.get(
    '/users',
    { preHandler: authed, schema: { response: { 200: Type.Array(PublicUser) } } },
    async () => auth.listUsers(),
  )

  // Any member can add another household member. The new person sets up
  // two-factor at their first sign-in.
  app.post(
    '/users',
    {
      ...strict,
      preHandler: authed,
      schema: { body: CreateUserRequest, response: { 201: PublicUser } },
    },
    async (req, reply) => {
      const { username, displayName, password } = req.body as CreateUserRequest
      const user = await auth.createUser(username, displayName, password)
      req.log.info({ username: user.username, by: req.session!.user.username }, 'account created')
      return reply.code(201).send(user)
    },
  )

  app.get(
    '/me',
    {
      preHandler: authed,
      schema: {
        response: {
          200: Type.Object({ user: PublicUser, recoveryCodesLeft: Type.Number() }),
        },
      },
    },
    async (req) => ({
      user: req.session!.user,
      recoveryCodesLeft: auth.remainingRecoveryCodes(req.session!.user.id),
    }),
  )
}
