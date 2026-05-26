import { describe, expect, test } from 'vitest'
import { canStartVoiceCapture } from './call-state'

describe('canStartVoiceCapture', () => {
  test('allows normal recording only when ready', () => {
    expect(canStartVoiceCapture({ status: 'ready', connected: true })).toBe(true)
    expect(canStartVoiceCapture({ status: 'thinking', connected: true })).toBe(false)
  })

  test('allows automatic phone-mode resume while the realtime session is connected', () => {
    expect(canStartVoiceCapture({ status: 'thinking', connected: true, force: true })).toBe(true)
  })

  test('does not force recording after disconnect or connection failure', () => {
    expect(canStartVoiceCapture({ status: 'idle', connected: false, force: true })).toBe(false)
    expect(canStartVoiceCapture({ status: 'error', connected: false, force: true })).toBe(false)
  })
})
