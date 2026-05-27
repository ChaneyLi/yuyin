import { describe, expect, test } from 'vitest'
import {
  ASTERISK_AUDIOSOCKET_KIND,
  audioSocketKindToSampleRate,
  decodeAudioSocketFrames,
  encodeAudioSocketFrame,
  sampleRateToAudioSocketKind,
} from './asterisk-audiosocket'

describe('Asterisk AudioSocket protocol helpers', () => {
  test('encodes a frame with one-byte kind and big-endian payload length', () => {
    const encoded = encodeAudioSocketFrame({
      kind: ASTERISK_AUDIOSOCKET_KIND.slin8,
      payload: new Uint8Array([0x01, 0x02, 0x03]),
    })

    expect(Array.from(encoded)).toEqual([0x10, 0x00, 0x03, 0x01, 0x02, 0x03])
  })

  test('decodes multiple complete frames and returns trailing partial bytes', () => {
    const input = new Uint8Array([
      0x01,
      0x00,
      0x02,
      0xaa,
      0xbb,
      0x10,
      0x00,
      0x02,
      0x01,
      0x02,
      0xff,
      0x00,
    ])

    const result = decodeAudioSocketFrames(input)

    expect(result.frames).toEqual([
      { kind: 0x01, payload: new Uint8Array([0xaa, 0xbb]) },
      { kind: 0x10, payload: new Uint8Array([0x01, 0x02]) },
    ])
    expect(Array.from(result.remaining)).toEqual([0xff, 0x00])
  })

  test('maps AudioSocket signed-linear frame kinds to sample rates', () => {
    expect(audioSocketKindToSampleRate(ASTERISK_AUDIOSOCKET_KIND.slin8)).toBe(8000)
    expect(audioSocketKindToSampleRate(ASTERISK_AUDIOSOCKET_KIND.slin16)).toBe(16000)
    expect(audioSocketKindToSampleRate(ASTERISK_AUDIOSOCKET_KIND.slin24)).toBe(24000)
    expect(audioSocketKindToSampleRate(0x99)).toBeNull()
  })

  test('maps supported sample rates to AudioSocket frame kinds', () => {
    expect(sampleRateToAudioSocketKind(8000)).toBe(ASTERISK_AUDIOSOCKET_KIND.slin8)
    expect(sampleRateToAudioSocketKind(16000)).toBe(ASTERISK_AUDIOSOCKET_KIND.slin16)
    expect(sampleRateToAudioSocketKind(24000)).toBe(ASTERISK_AUDIOSOCKET_KIND.slin24)
    expect(() => sampleRateToAudioSocketKind(11025)).toThrow('Unsupported AudioSocket sample rate')
  })

  test('rejects payloads that cannot fit in the two-byte length field', () => {
    expect(() =>
      encodeAudioSocketFrame({
        kind: ASTERISK_AUDIOSOCKET_KIND.slin8,
        payload: new Uint8Array(65_536),
      }),
    ).toThrow('AudioSocket payload is too large')
  })
})
