import net from 'node:net'
import { Buffer } from 'node:buffer'
import WebSocket from 'ws'
import {
  ASTERISK_AUDIOSOCKET_KIND,
  audioSocketKindToSampleRate,
  chunkPcm16AudioSocketFrames,
  decodeAudioSocketFrames,
  encodeAudioSocketFrame,
} from '../src/lib/asterisk-audiosocket'
import { updateLocalVad, type LocalVadState } from '../src/lib/local-vad'
import { resolveRealtimeEndpoint } from '../src/lib/realtime-endpoint'
import { buildOpeningLineEvents } from '../src/lib/session'
import { calculatePcm16Rms, resamplePcm16Linear } from '../src/lib/telephony-codec'

const STEPFUN_SAMPLE_RATE = 24000

type BridgeOptions = {
  listenHost: string
  listenPort: number
  apiKey: string
  endpointUrl: string
  model: string
  voice: string
  instructions: string
  openingLine: string
  outgoingSampleRate: number
  vadThreshold: number
  vadSilenceMs: number
  minSpeechChunks: number
  outboundFrameDurationMs: number
}

function base64ToPcm16(base64: string): Int16Array {
  const bytes = Buffer.from(base64, 'base64')
  return new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
}

function pcm16ToBase64(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64')
}

function payloadToPcm16(payload: Uint8Array): Int16Array {
  return new Int16Array(payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength))
}

function buildSessionUpdate(options: BridgeOptions) {
  return {
    type: 'session.update',
    session: {
      modalities: ['text', 'audio'],
      instructions: options.instructions,
      voice: options.voice,
      input_audio_format: 'pcm16',
      output_audio_format: 'pcm16',
      turn_detection: null,
    },
  }
}

function envNumber(name: string, fallback: number) {
  const value = Number(process.env[name] || fallback)
  return Number.isFinite(value) ? value : fallback
}

function buildOptions(): BridgeOptions {
  const endpoint = resolveRealtimeEndpoint(process.env.ASTERISK_STEPFUN_ENDPOINT)
  const apiKey = process.env.STEPFUN_API_KEY
  if (!apiKey) {
    throw new Error('Set STEPFUN_API_KEY before running the Asterisk AudioSocket bridge.')
  }

  return {
    listenHost: process.env.ASTERISK_AUDIOSOCKET_HOST || '0.0.0.0',
    listenPort: envNumber('ASTERISK_AUDIOSOCKET_PORT', 9092),
    apiKey,
    endpointUrl: endpoint.url,
    model: process.env.ASTERISK_STEPFUN_MODEL || 'step-audio-2',
    voice: process.env.ASTERISK_STEPFUN_VOICE || 'qingchunshaonv',
    instructions:
      process.env.ASTERISK_STEPFUN_INSTRUCTIONS ||
      '你是一个通过 SIP 电话线路对话的 AI 语音助手。回答要简短、自然，并说明自己是 AI。',
    openingLine:
      process.env.ASTERISK_STEPFUN_OPENING ||
      '你好，我是一个 AI 语音助手，现在通过本地 SIP 电话和你通话。请问你现在方便简单聊两句吗？',
    outgoingSampleRate: envNumber('ASTERISK_AUDIOSOCKET_SAMPLE_RATE', 8000),
    vadThreshold: envNumber('ASTERISK_VAD_THRESHOLD', 600),
    vadSilenceMs: envNumber('ASTERISK_VAD_SILENCE_MS', 650),
    minSpeechChunks: envNumber('ASTERISK_MIN_SPEECH_CHUNKS', 8),
    outboundFrameDurationMs: envNumber('ASTERISK_AUDIOSOCKET_FRAME_MS', 20),
  }
}

class AudioSocketStepFunSession {
  private upstream: WebSocket | undefined
  private upstreamReady = false
  private sessionUpdated = false
  private openingSent = false
  private responseActive = false
  private pendingUpstreamEvents: unknown[] = []
  private pendingAudioSocketBytes: Uint8Array<ArrayBufferLike> = new Uint8Array()
  private vadState: LocalVadState = { heardSpeech: false, lastSpeechAt: 0 }
  private audioChunksSinceCommit = 0
  private mediaClockMs = 0
  private inboundAudioFrames = 0
  private outboundAudioFrames = 0
  private outboundAudioQueue: Uint8Array[] = []
  private outboundAudioTimer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly callSocket: net.Socket,
    private readonly options: BridgeOptions,
  ) {}

  start() {
    this.connectUpstream()
    this.callSocket.on('data', (chunk) => {
      this.handleAudioSocketData(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
    })
    this.callSocket.on('close', () => this.close())
    this.callSocket.on('error', (error) => {
      console.error(`[audiosocket] call socket error: ${error.message}`)
      this.close()
    })
  }

  private connectUpstream() {
    this.upstream = new WebSocket(`${this.options.endpointUrl}?model=${encodeURIComponent(this.options.model)}`, {
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
      },
    })

    this.upstream.on('open', () => {
      console.log('[audiosocket] StepFun upstream open')
      this.upstreamReady = true
      this.sendUpstream(buildSessionUpdate(this.options))
      this.sendUpstream({ type: 'input_audio_buffer.clear' })
      for (const event of this.pendingUpstreamEvents.splice(0)) {
        this.sendUpstream(event)
      }
    })

    this.upstream.on('message', (message) => this.handleUpstreamMessage(message.toString()))
    this.upstream.on('close', (code, reason) => {
      console.log(`[audiosocket] StepFun upstream close code=${code} reason=${reason.toString() || '-'}`)
      this.upstreamReady = false
      this.callSocket.end()
    })
    this.upstream.on('error', (error) => {
      console.error(`[audiosocket] StepFun upstream error: ${error.message}`)
      this.callSocket.end()
    })
  }

  private sendUpstream(payload: unknown) {
    if (this.upstreamReady && this.upstream?.readyState === WebSocket.OPEN) {
      this.upstream.send(JSON.stringify(payload))
      return
    }
    this.pendingUpstreamEvents.push(payload)
  }

  private maybeSendOpening() {
    if (!this.sessionUpdated || this.openingSent) {
      return
    }

    this.openingSent = true
    console.log('[audiosocket] sending opening line')
    for (const event of buildOpeningLineEvents(this.options.openingLine)) {
      this.sendUpstream(event)
    }
  }

  private handleAudioSocketData(chunk: Uint8Array<ArrayBufferLike>) {
    const combined = new Uint8Array(this.pendingAudioSocketBytes.length + chunk.length)
    combined.set(this.pendingAudioSocketBytes)
    combined.set(chunk, this.pendingAudioSocketBytes.length)
    const { frames, remaining } = decodeAudioSocketFrames(combined)
    this.pendingAudioSocketBytes = remaining

    for (const frame of frames) {
      if (frame.kind === ASTERISK_AUDIOSOCKET_KIND.uuid) {
        console.log(`[audiosocket] call uuid=${Buffer.from(frame.payload).toString('hex')}`)
        continue
      }
      if (frame.kind === ASTERISK_AUDIOSOCKET_KIND.hangup || frame.kind === ASTERISK_AUDIOSOCKET_KIND.error) {
        this.close()
        continue
      }

      const sampleRate = audioSocketKindToSampleRate(frame.kind)
      if (!sampleRate) {
        continue
      }
      this.handleAudioPayload(frame.payload, sampleRate)
    }
  }

  private handleAudioPayload(payload: Uint8Array, sampleRate: number) {
    const callerPcm = payloadToPcm16(payload)
    const durationMs = Math.max(1, Math.round((callerPcm.length / sampleRate) * 1000))
    this.mediaClockMs += durationMs

    const rms = calculatePcm16Rms(callerPcm)
    this.inboundAudioFrames += 1
    if (this.inboundAudioFrames === 1 || this.inboundAudioFrames % 100 === 0) {
      console.log(
        `[audiosocket] inbound audio frames=${this.inboundAudioFrames} rate=${sampleRate} samples=${callerPcm.length} rms=${Math.round(rms)}`,
      )
    }
    if (this.responseActive && rms >= this.options.vadThreshold) {
      this.sendUpstream({ type: 'response.cancel' })
      this.responseActive = false
      this.clearOutboundAudioQueue()
    }

    const stepFunPcm =
      sampleRate === STEPFUN_SAMPLE_RATE ? callerPcm : resamplePcm16Linear(callerPcm, sampleRate, STEPFUN_SAMPLE_RATE)
    this.sendUpstream({
      type: 'input_audio_buffer.append',
      audio: pcm16ToBase64(stepFunPcm),
    })
    this.audioChunksSinceCommit += 1

    const nextVadState = updateLocalVad(this.vadState, {
      now: this.mediaClockMs,
      rms,
      threshold: this.options.vadThreshold,
      silenceMs: this.options.vadSilenceMs,
    })
    this.vadState = {
      heardSpeech: nextVadState.shouldCommit ? false : nextVadState.heardSpeech,
      lastSpeechAt: nextVadState.shouldCommit ? 0 : nextVadState.lastSpeechAt,
    }

    if (
      nextVadState.shouldCommit &&
      this.audioChunksSinceCommit >= this.options.minSpeechChunks &&
      !this.responseActive
    ) {
      console.log(`[audiosocket] committing caller audio frames=${this.audioChunksSinceCommit}`)
      this.sendUpstream({ type: 'input_audio_buffer.commit' })
      this.sendUpstream({ type: 'response.create' })
      this.audioChunksSinceCommit = 0
    }
  }

  private handleUpstreamMessage(message: string) {
    let event: { type?: string; delta?: string } | undefined
    try {
      event = JSON.parse(message) as { type?: string; delta?: string }
    } catch {
      return
    }

    if (event.type === 'session.updated') {
      console.log('[audiosocket] StepFun session updated')
      this.sessionUpdated = true
      this.maybeSendOpening()
    } else if (event.type === 'response.created') {
      console.log('[audiosocket] StepFun response created')
      this.responseActive = true
    } else if (event.type === 'response.audio.delta' && event.delta) {
      this.sendAudioToAsterisk(event.delta)
    } else if (event.type === 'response.done') {
      console.log('[audiosocket] StepFun response done')
      this.responseActive = false
    } else if (event.type === 'error') {
      console.error(`[audiosocket] StepFun error: ${message}`)
    }
  }

  private sendAudioToAsterisk(base64Pcm16: string) {
    const stepFunPcm = base64ToPcm16(base64Pcm16)
    const outgoingPcm =
      this.options.outgoingSampleRate === STEPFUN_SAMPLE_RATE
        ? stepFunPcm
        : resamplePcm16Linear(stepFunPcm, STEPFUN_SAMPLE_RATE, this.options.outgoingSampleRate)
    const frames = chunkPcm16AudioSocketFrames({
      samples: outgoingPcm,
      sampleRate: this.options.outgoingSampleRate,
      frameDurationMs: this.options.outboundFrameDurationMs,
    })
    for (const frame of frames) {
      this.outboundAudioQueue.push(encodeAudioSocketFrame(frame))
    }
    this.pumpOutboundAudio()
  }

  private pumpOutboundAudio() {
    if (this.outboundAudioTimer || this.callSocket.destroyed) {
      return
    }

    const nextFrame = this.outboundAudioQueue.shift()
    if (!nextFrame) {
      return
    }

    this.callSocket.write(Buffer.from(nextFrame.buffer, nextFrame.byteOffset, nextFrame.byteLength))
    this.outboundAudioFrames += 1
    if (this.outboundAudioFrames === 1 || this.outboundAudioFrames % 100 === 0) {
      console.log(
        `[audiosocket] outbound audio frames=${this.outboundAudioFrames} rate=${this.options.outgoingSampleRate} samples=${Math.round(
          (this.options.outgoingSampleRate * this.options.outboundFrameDurationMs) / 1000,
        )} queued=${this.outboundAudioQueue.length}`,
      )
    }
    this.outboundAudioTimer = setTimeout(() => {
      this.outboundAudioTimer = undefined
      this.pumpOutboundAudio()
    }, this.options.outboundFrameDurationMs)
  }

  private clearOutboundAudioQueue() {
    this.outboundAudioQueue = []
    if (this.outboundAudioTimer) {
      clearTimeout(this.outboundAudioTimer)
      this.outboundAudioTimer = undefined
    }
  }

  private close() {
    this.clearOutboundAudioQueue()
    this.upstream?.close()
    if (!this.callSocket.destroyed) {
      this.callSocket.end()
    }
  }
}

function main() {
  const options = buildOptions()
  const server = net.createServer((socket) => {
    console.log(`[audiosocket] accepted ${socket.remoteAddress}:${socket.remotePort}`)
    new AudioSocketStepFunSession(socket, options).start()
  })

  server.listen(options.listenPort, options.listenHost, () => {
    console.log(`[audiosocket] listening on ${options.listenHost}:${options.listenPort}`)
    console.log(`[audiosocket] StepFun endpoint=${new URL(options.endpointUrl).host} model=${options.model}`)
  })
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
