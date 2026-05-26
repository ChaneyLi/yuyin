import { describe, expect, test } from 'vitest'
import { endpointOptions, resolveRealtimeEndpoint } from './realtime-endpoint'

describe('resolveRealtimeEndpoint', () => {
  test('returns the Chinese open platform endpoint by default', () => {
    expect(resolveRealtimeEndpoint(undefined)).toBe(endpointOptions[0])
  })

  test('returns a configured endpoint by id', () => {
    expect(resolveRealtimeEndpoint('global').url).toBe('wss://api.stepfun.ai/v1/realtime')
  })

  test('falls back to the default endpoint for unknown ids', () => {
    expect(resolveRealtimeEndpoint('unknown').id).toBe('cn')
  })
})
