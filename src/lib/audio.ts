export const OUTPUT_SAMPLE_RATE = 24000
export const INPUT_SAMPLE_RATE = 24000

export function float32ToPcm16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length)
  for (let index = 0; index < input.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, input[index]))
    output[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff
  }
  return output
}

export function pcm16ToFloat32(input: Int16Array): Float32Array {
  const output = new Float32Array(input.length)
  for (let index = 0; index < input.length; index += 1) {
    output[index] = input[index] / 0x8000
  }
  return output
}

export function calculateRms(input: Float32Array): number {
  if (input.length === 0) {
    return 0
  }

  let sum = 0
  for (let index = 0; index < input.length; index += 1) {
    sum += input[index] * input[index]
  }
  return Math.sqrt(sum / input.length)
}

export function resampleLinear(input: Float32Array, sourceRate: number, targetRate: number): Float32Array {
  if (sourceRate === targetRate) {
    return input
  }

  if (input.length === 0) {
    return new Float32Array()
  }

  const outputLength = Math.max(1, Math.round((input.length * targetRate) / sourceRate))
  const output = new Float32Array(outputLength)
  const ratio = sourceRate / targetRate

  for (let index = 0; index < outputLength; index += 1) {
    const sourceIndex = index * ratio
    const leftIndex = Math.floor(sourceIndex)
    const rightIndex = Math.min(leftIndex + 1, input.length - 1)
    const weight = sourceIndex - leftIndex
    output[index] = input[leftIndex] * (1 - weight) + input[rightIndex] * weight
  }

  return output
}

export function pcm16ToBase64(input: Int16Array): string {
  const bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

export function base64ToPcm16(input: string): Int16Array {
  const binary = atob(input)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Int16Array(bytes.buffer)
}

type ChunkCallback = (base64Pcm16: string, rms: number) => void
type StreamerStartOptions = {
  inputDeviceId?: string
}

export type AudioDeviceOption = {
  deviceId: string
  label: string
}

export function buildMicrophoneConstraints(inputDeviceId?: string): MediaStreamConstraints {
  const audio: MediaTrackConstraints = {
    channelCount: 1,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  }

  if (inputDeviceId) {
    audio.deviceId = { exact: inputDeviceId }
  }

  return { audio }
}

export function mediaDeviceOptions(
  devices: Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>[],
  kind: MediaDeviceKind,
  fallbackLabel: string,
): AudioDeviceOption[] {
  return [
    { deviceId: '', label: '系统默认' },
    ...devices
      .filter((device) => device.kind === kind)
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `${fallbackLabel} ${index + 1}`,
      })),
  ]
}

type AudioContextWithSinkId = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>
}

export class MicrophonePcmStreamer {
  private audioContext: AudioContext | null = null
  private mediaStream: MediaStream | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private processor: ScriptProcessorNode | null = null

  async start(onChunk: ChunkCallback, options: StreamerStartOptions = {}) {
    if (this.mediaStream) {
      return
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext
    this.audioContext = new AudioContextCtor()
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume()
    }
    this.mediaStream = await navigator.mediaDevices.getUserMedia(buildMicrophoneConstraints(options.inputDeviceId))

    this.source = this.audioContext.createMediaStreamSource(this.mediaStream)
    this.processor = this.audioContext.createScriptProcessor(1024, 1, 1)
    this.processor.onaudioprocess = (event) => {
      const channel = event.inputBuffer.getChannelData(0)
      const output = event.outputBuffer.getChannelData(0)
      output.fill(0)
      const copy = new Float32Array(channel.length)
      copy.set(channel)
      const resampled = resampleLinear(copy, this.audioContext?.sampleRate ?? INPUT_SAMPLE_RATE, INPUT_SAMPLE_RATE)
      onChunk(pcm16ToBase64(float32ToPcm16(resampled)), calculateRms(copy))
    }

    this.source.connect(this.processor)
    this.processor.connect(this.audioContext.destination)
  }

  async stop() {
    this.processor?.disconnect()
    this.source?.disconnect()
    this.mediaStream?.getTracks().forEach((track) => track.stop())
    this.processor = null
    this.source = null
    this.mediaStream = null

    if (this.audioContext) {
      await this.audioContext.close()
      this.audioContext = null
    }
  }
}

export class Pcm16StreamPlayer {
  private audioContext: AudioContext | null = null
  private nextStartTime = 0
  private sources = new Set<AudioBufferSourceNode>()
  private outputDeviceId = ''

  constructor(private readonly sampleRate = OUTPUT_SAMPLE_RATE) {}

  async setOutputDevice(outputDeviceId: string) {
    this.outputDeviceId = outputDeviceId
    if (this.audioContext) {
      await this.applyOutputDevice()
    }
  }

  async appendBase64(base64Pcm16: string) {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext
    if (!this.audioContext) {
      this.audioContext = new AudioContextCtor()
      this.nextStartTime = this.audioContext.currentTime
      await this.applyOutputDevice()
    }

    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume()
    }

    const samples = new Float32Array(pcm16ToFloat32(base64ToPcm16(base64Pcm16)))
    const audioBuffer = this.audioContext.createBuffer(1, samples.length, this.sampleRate)
    audioBuffer.copyToChannel(samples, 0)

    const source = this.audioContext.createBufferSource()
    source.buffer = audioBuffer
    source.connect(this.audioContext.destination)

    const startAt = Math.max(this.audioContext.currentTime + 0.02, this.nextStartTime)
    this.nextStartTime = startAt + audioBuffer.duration
    this.sources.add(source)
    source.onended = () => {
      this.sources.delete(source)
    }
    source.start(startAt)
  }

  private async applyOutputDevice() {
    const audioContext = this.audioContext as AudioContextWithSinkId | null
    if (!audioContext || typeof audioContext.setSinkId !== 'function') {
      if (this.outputDeviceId) {
        throw new Error('当前浏览器不支持为 Web Audio 单独选择输出设备。请在系统声音设置里切换默认输出。')
      }
      return
    }

    await audioContext.setSinkId(this.outputDeviceId || 'default')
  }

  clear() {
    for (const source of this.sources) {
      source.onended = null
      try {
        source.stop()
      } catch {
        // The source may already have ended.
      }
    }
    this.sources.clear()
    if (this.audioContext) {
      this.nextStartTime = this.audioContext.currentTime
    }
  }

  getRemainingPlaybackMs() {
    if (!this.audioContext) {
      return 0
    }

    return Math.max(0, Math.round((this.nextStartTime - this.audioContext.currentTime) * 1000))
  }
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext
  }
}
