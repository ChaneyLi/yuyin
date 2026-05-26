import { describe, expect, test } from 'vitest'
import { formatMediaError } from './media-error'

describe('formatMediaError', () => {
  test('explains denied microphone permission in Chinese', () => {
    const error = new DOMException('Permission denied', 'NotAllowedError')

    expect(formatMediaError(error)).toContain('麦克风权限被拒绝')
  })

  test('keeps unknown error messages visible', () => {
    expect(formatMediaError(new Error('Device busy'))).toContain('Device busy')
  })
})
