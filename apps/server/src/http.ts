// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AuthenticatedSession, AuthService } from './auth'
import type { Config } from './config'

export const SESSION_COOKIE = 'cnotes_session'

declare module 'fastify' {
  interface FastifyRequest {
    session: AuthenticatedSession | null
  }
}

export function sessionFromRequest(
  auth: AuthService,
  req: FastifyRequest,
): AuthenticatedSession | null {
  return auth.validateSession(req.cookies[SESSION_COOKIE])
}

/** preHandler: rejects requests without a valid session. */
export function requireSession(auth: AuthService) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    req.session = sessionFromRequest(auth, req)
    if (!req.session) return reply.code(401).send({ error: 'Not signed in' })
  }
}

export function cookieSecure(config: Config, req: FastifyRequest): boolean {
  return config.cookieSecure === 'auto' ? req.protocol === 'https' : config.cookieSecure
}
