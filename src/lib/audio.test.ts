import { describe, expect, test } from 'vitest'
import {
  base64ToPcm16,
  buildMicrophoneConstraints,
  calculateRms,
  mediaDeviceOptions,
  pcm16ToBase64,
  pcm16ToFloat32,
  resampleLinear,
} from './audio'

describe('audio conversion helpers', () => {
  test('encodes PCM16 little-endian bytes as base64 and decodes them back', () => {
    const pcm = new Int16Array([-32768, -16384, 0, 16384, 32767])

    const encoded = pcm16ToBase64(pcm)
    const decoded = base64ToPcm16(encoded)

    expect(Array.from(decoded)).toEqual(Array.from(pcm))
  })

  test('converts PCM16 samples into normalized Float32 audio samples', () => {
    const pcm = new Int16Array([-32768, 0, 32767])

    const floats = pcm16ToFloat32(pcm)

    expect(Array.from(floats)).toEqual([-1, 0, 32767 / 32768])
  })

  test('calculates root mean square volume for local VAD', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 0])

    expect(calculateRms(samples)).toBeCloseTo(Math.sqrt(0.5 / 4), 6)
  })

  test('resamples audio to the target sample rate', () => {
    const input = new Float32Array([0, 1, 0, -1])

    const output = resampleLinear(input, 48000, 24000)

    expect(output.length).toBe(2)
    expect(output[0]).toBeCloseTo(0, 6)
    expect(output[1]).toBeCloseTo(0, 6)
  })

  test('builds default microphone constraints without pinning a device', () => {
    expect(buildMicrophoneConstraints()).toEqual({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
  })

  test('pins microphone capture to the selected hardware bridge input', () => {
    expect(buildMicrophoneConstraints('usb-input-1')).toEqual({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        deviceId: { exact: 'usb-input-1' },
      },
    })
  })

  test('formats media devices with a system default option and stable fallbacks', () => {
    const devices = [
      { deviceId: 'in-1', kind: 'audioinput', label: 'USB 声卡输入' },
      { deviceId: 'out-1', kind: 'audiooutput', label: '' },
      { deviceId: 'camera-1', kind: 'videoinput', label: 'Camera' },
    ] as MediaDeviceInfo[]

    expect(mediaDeviceOptions(devices, 'audiooutput', '输出设备')).toEqual([
      { deviceId: '', label: '系统默认' },
      { deviceId: 'out-1', label: '输出设备 1' },
    ])
  })
})
