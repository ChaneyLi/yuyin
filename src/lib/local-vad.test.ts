import { describe, expect, test } from 'vitest'
import { updateLocalVad } from './local-vad'

describe('updateLocalVad', () => {
  test('marks speech when rms crosses threshold', () => {
    const state = updateLocalVad(
      { heardSpeech: false, lastSpeechAt: 0 },
      { now: 1000, rms: 0.03, threshold: 0.015, silenceMs: 900 },
    )

    expect(state.heardSpeech).toBe(true)
    expect(state.lastSpeechAt).toBe(1000)
    expect(state.shouldCommit).toBe(false)
  })

  test('commits after enough silence following speech', () => {
    const state = updateLocalVad(
      { heardSpeech: true, lastSpeechAt: 1000 },
      { now: 2000, rms: 0.002, threshold: 0.015, silenceMs: 900 },
    )

    expect(state.shouldCommit).toBe(true)
  })
})
