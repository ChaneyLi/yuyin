import { describe, expect, test } from 'vitest'
import {
  calculatePcm16Rms,
  decodeBase64MuLawToPcm16,
  encodePcm16ToBase64MuLaw,
  resamplePcm16Linear,
  stepFunPcm16ToTwilioPayload,
  twilioPayloadToStepFunPcm16,
} from './telephony-codec'

describe('telephony codec helpers', () => {
  test('round-trips PCM16 samples through G.711 mu-law with expected lossiness', () => {
    const pcm = new Int16Array([0, 1000, -1000, 12000, -12000])

    const encoded = encodePcm16ToBase64MuLaw(pcm)
    const decoded = decodeBase64MuLawToPcm16(encoded)

    expect(decoded.length).toBe(pcm.length)
    expect(Math.abs(decoded[0])).toBeLessThanOrEqual(4)
    expect(decoded[1]).toBeGreaterThan(0)
    expect(decoded[2]).toBeLessThan(0)
    expect(decoded[3]).toBeGreaterThan(9000)
    expect(decoded[4]).toBeLessThan(-9000)
  })

  test('resamples PCM16 linearly between telephone and StepFun sample rates', () => {
    const input = new Int16Array([0, 8000, 16000])

    const output = resamplePcm16Linear(input, 8000, 24000)

    expect(output.length).toBe(9)
    expect(output[0]).toBe(0)
    expect(output[3]).toBeCloseTo(8000, -2)
    expect(output[6]).toBeCloseTo(16000, -2)
  })

  test('calculates PCM16 RMS for telephony VAD', () => {
    expect(calculatePcm16Rms(new Int16Array([0, 3000, -3000, 0]))).toBeCloseTo(Math.sqrt(18_000_000 / 4), 6)
  })

  test('converts a 20ms Twilio media payload into StepFun PCM16/24k base64', () => {
    const twilioSamples = new Int16Array(160)
    twilioSamples.fill(1200)

    const stepPayload = twilioPayloadToStepFunPcm16(encodePcm16ToBase64MuLaw(twilioSamples))
    const stepBytes = Buffer.from(stepPayload, 'base64')

    expect(stepBytes.byteLength).toBe(480 * 2)
  })

  test('converts a StepFun PCM16/24k delta into a 20ms Twilio mu-law media payload', () => {
    const stepSamples = new Int16Array(480)
    stepSamples.fill(-1600)

    const twilioPayload = stepFunPcm16ToTwilioPayload(Buffer.from(stepSamples.buffer).toString('base64'))
    const twilioBytes = Buffer.from(twilioPayload, 'base64')

    expect(twilioBytes.byteLength).toBe(160)
  })
})
