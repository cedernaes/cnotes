// SPDX-License-Identifier: AGPL-3.0-or-later
import { Type, type Static } from '@sinclair/typebox'

export const APP_NAME = 'Cnotes'

/** Where the source code of this instance can be found (AGPL-3.0 section 13). */
export const DEFAULT_SOURCE_URL = 'https://github.com/cedernaes/cnotes'

export const HealthResponse = Type.Object({
  status: Type.Literal('ok'),
  version: Type.String(),
})
export type HealthResponse = Static<typeof HealthResponse>
