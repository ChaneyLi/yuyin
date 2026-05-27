export const ASTERISK_AUDIOSOCKET_KIND = {
  hangup: 0x00,
  uuid: 0x01,
  dtmf: 0x03,
  slin8: 0x10,
  slin12: 0x11,
  slin16: 0x12,
  slin24: 0x13,
  slin32: 0x14,
  slin44: 0x15,
  slin48: 0x16,
  slin96: 0x17,
  slin192: 0x18,
  error: 0xff,
} as const

export type AudioSocketFrame = {
  kind: number
  payload: Uint8Array
}

type ChunkPcm16AudioSocketFramesOptions = {
  samples: Int16Array
  sampleRate: number
  frameDurationMs?: number
}

const kindToSampleRate = new Map<number, number>([
  [ASTERISK_AUDIOSOCKET_KIND.slin8, 8000],
  [ASTERISK_AUDIOSOCKET_KIND.slin12, 12000],
  [ASTERISK_AUDIOSOCKET_KIND.slin16, 16000],
  [ASTERISK_AUDIOSOCKET_KIND.slin24, 24000],
  [ASTERISK_AUDIOSOCKET_KIND.slin32, 32000],
  [ASTERISK_AUDIOSOCKET_KIND.slin44, 44100],
  [ASTERISK_AUDIOSOCKET_KIND.slin48, 48000],
  [ASTERISK_AUDIOSOCKET_KIND.slin96, 96000],
  [ASTERISK_AUDIOSOCKET_KIND.slin192, 192000],
])

export function encodeAudioSocketFrame({ kind, payload }: AudioSocketFrame): Uint8Array {
  if (payload.length > 0xffff) {
    throw new Error('AudioSocket payload is too large')
  }

  const output = new Uint8Array(3 + payload.length)
  output[0] = kind
  output[1] = (payload.length >> 8) & 0xff
  output[2] = payload.length & 0xff
  output.set(payload, 3)
  return output
}

export function decodeAudioSocketFrames(input: Uint8Array): { frames: AudioSocketFrame[]; remaining: Uint8Array } {
  const frames: AudioSocketFrame[] = []
  let offset = 0

  while (offset + 3 <= input.length) {
    const kind = input[offset]
    const payloadLength = (input[offset + 1] << 8) | input[offset + 2]
    const frameEnd = offset + 3 + payloadLength
    if (frameEnd > input.length) {
      break
    }

    frames.push({
      kind,
      payload: input.slice(offset + 3, frameEnd),
    })
    offset = frameEnd
  }

  return {
    frames,
    remaining: input.slice(offset),
  }
}

export function audioSocketKindToSampleRate(kind: number): number | null {
  return kindToSampleRate.get(kind) ?? null
}

export function sampleRateToAudioSocketKind(sampleRate: number): number {
  for (const [kind, mappedSampleRate] of kindToSampleRate) {
    if (mappedSampleRate === sampleRate) {
      return kind
    }
  }
  throw new Error(`Unsupported AudioSocket sample rate: ${sampleRate}`)
}

export function chunkPcm16AudioSocketFrames({
  samples,
  sampleRate,
  frameDurationMs = 20,
}: ChunkPcm16AudioSocketFramesOptions): AudioSocketFrame[] {
  if (frameDurationMs <= 0) {
    throw new Error('AudioSocket frame duration must be positive')
  }

  const kind = sampleRateToAudioSocketKind(sampleRate)
  const samplesPerFrame = Math.max(1, Math.round((sampleRate * frameDurationMs) / 1000))
  const frames: AudioSocketFrame[] = []

  for (let offset = 0; offset < samples.length; offset += samplesPerFrame) {
    const chunk = samples.slice(offset, Math.min(offset + samplesPerFrame, samples.length))
    frames.push({
      kind,
      payload: new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength),
    })
  }

  return frames
}
