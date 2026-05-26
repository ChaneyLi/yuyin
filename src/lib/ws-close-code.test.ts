import { describe, expect, test } from 'vitest'
import { normalizeCloseCode } from './ws-close-code'

describe('normalizeCloseCode', () => {
  test('passes through valid application close codes', () => {
    expect(normalizeCloseCode(4001)).toBe(4001)
  })

  test('replaces reserved or invalid close codes with normal closure', () => {
    expect(normalizeCloseCode(1006)).toBe(1000)
    expect(normalizeCloseCode(999)).toBe(1000)
    expect(normalizeCloseCode(5000)).toBe(1000)
  })
})
