// SPDX-License-Identifier: AGPL-3.0-or-later
import { Value } from '@sinclair/typebox/value'
import { describe, expect, it } from 'vitest'
import { HealthResponse, Username } from './api'

describe('api schemas', () => {
  it('validates health responses', () => {
    expect(Value.Check(HealthResponse, { status: 'ok', version: '0.0.0' })).toBe(true)
    expect(Value.Check(HealthResponse, { status: 'down', version: '0.0.0' })).toBe(false)
  })
  it('restricts usernames', () => {
    expect(Value.Check(Username, 'sara')).toBe(true)
    expect(Value.Check(Username, 'sa ra')).toBe(false)
  })
})
