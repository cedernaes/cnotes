// SPDX-License-Identifier: AGPL-3.0-or-later
import { Value } from '@sinclair/typebox/value'
import { describe, expect, it } from 'vitest'
import { HealthResponse } from './index'

describe('HealthResponse', () => {
  it('accepts a valid response', () => {
    expect(Value.Check(HealthResponse, { status: 'ok', version: '0.0.0' })).toBe(true)
  })

  it('rejects an invalid status', () => {
    expect(Value.Check(HealthResponse, { status: 'down', version: '0.0.0' })).toBe(false)
  })
})
