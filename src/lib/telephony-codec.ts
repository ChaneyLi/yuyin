const MU_LAW_BIAS = 0x84
const MU_LAW_CLIP = 32635
const TWILIO_SAMPLE_RATE = 8000
const STEPFUN_SAMPLE_RATE = 24000

function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
}

function base64ToBytes(base64: string): Uint8Array {
  return new Uint8Array(Buffer.from(base64, 'base64'))
}

function pcm16ToBase64Node(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64')
}

function base64ToPcm16Node(base64: string): Int16Array {
  const bytes = Buffer.from(base64, 'base64')
  return new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
}

export function linear16ToMuLawSample(sample: number): number {
  let clipped = Math.max(-MU_LAW_CLIP, Math.min(MU_LAW_CLIP, Math.trunc(sample)))
  let sign = 0
  if (clipped < 0) {
    sign = 0x80
    clipped = -clipped
  }

  clipped += MU_LAW_BIAS

  let exponent = 7
  for (let mask = 0x4000; (clipped & mask) === 0 && exponent > 0; mask >>= 1) {
    exponent -= 1
  }

  const mantissa = (clipped >> (exponent + 3)) & 0x0f
  return ~(sign | (exponent << 4) | mantissa) & 0xff
}

export function muLawToLinear16Sample(muLaw: number): number {
  const inverted = ~muLaw & 0xff
  let sample = ((inverted & 0x0f) << 3) + MU_LAW_BIAS
  sample <<= (inverted & 0x70) >> 4
  return inverted & 0x80 ? MU_LAW_BIAS - sample : sample - MU_LAW_BIAS
}

export function encodePcm16ToBase64MuLaw(samples: Int16Array): string {
  const output = new Uint8Array(samples.length)
  for (let index = 0; index < samples.length; index += 1) {
    output[index] = linear16ToMuLawSample(samples[index])
  }
  return bytesToBase64(output)
}

export function decodeBase64MuLawToPcm16(base64MuLaw: string): Int16Array {
  const input = base64ToBytes(base64MuLaw)
  const output = new Int16Array(input.length)
  for (let index = 0; index < input.length; index += 1) {
    output[index] = muLawToLinear16Sample(input[index])
  }
  return output
}

export function calculatePcm16Rms(input: Int16Array): number {
  if (input.length === 0) {
    return 0
  }

  let sum = 0
  for (let index = 0; index < input.length; index += 1) {
    sum += input[index] * input[index]
  }
  return Math.sqrt(sum / input.length)
}

export function resamplePcm16Linear(input: Int16Array, sourceRate: number, targetRate: number): Int16Array {
  if (sourceRate <= 0 || targetRate <= 0) {
    throw new Error('Sample rates must be positive')
  }

  if (sourceRate === targetRate) {
    return new Int16Array(input)
  }

  if (input.length === 0) {
    return new Int16Array()
  }

  const outputLength = Math.max(1, Math.round((input.length * targetRate) / sourceRate))
  const output = new Int16Array(outputLength)
  const ratio = sourceRate / targetRate

  for (let index = 0; index < outputLength; index += 1) {
    const sourceIndex = index * ratio
    const leftIndex = Math.floor(sourceIndex)
    const rightIndex = Math.min(leftIndex + 1, input.length - 1)
    const weight = sourceIndex - leftIndex
    const sample = input[leftIndex] * (1 - weight) + input[rightIndex] * weight
    output[index] = Math.max(-32768, Math.min(32767, Math.round(sample)))
  }

  return output
}

export function twilioPayloadToStepFunPcm16(base64MuLawPayload: string): string {
  const phonePcm = decodeBase64MuLawToPcm16(base64MuLawPayload)
  const stepFunPcm = resamplePcm16Linear(phonePcm, TWILIO_SAMPLE_RATE, STEPFUN_SAMPLE_RATE)
  return pcm16ToBase64Node(stepFunPcm)
}

export function stepFunPcm16ToTwilioPayload(base64Pcm16: string): string {
  const stepFunPcm = base64ToPcm16Node(base64Pcm16)
  const phonePcm = resamplePcm16Linear(stepFunPcm, STEPFUN_SAMPLE_RATE, TWILIO_SAMPLE_RATE)
  return encodePcm16ToBase64MuLaw(phonePcm)
}
