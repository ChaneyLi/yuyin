import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { ViteDevServer } from 'vite'
import WebSocket, { WebSocketServer } from 'ws'
import { updateLocalVad, type LocalVadState } from './local-vad'
import { resolveRealtimeEndpoint } from './realtime-endpoint'
import { buildOpeningLineEvents } from './session'
import {
  calculatePcm16Rms,
  decodeBase64MuLawToPcm16,
  stepFunPcm16ToTwilioPayload,
  twilioPayloadToStepFunPcm16,
} from './telephony-codec'
import {
  buildTwilioClearMessage,
  buildTwilioConnectStreamTwiml,
  buildTwilioMarkMessage,
  buildTwilioMediaMessage,
  parseTwilioMediaStreamMessage,
} from './twilio-media-stream'

export const TWILIO_INBOUND_PATH = '/voice/twilio/inbound'
export const TWILIO_MEDIA_PATH = '/voice/twilio/media'

type ResolveVoicePublicBaseUrlOptions = {
  configuredPublicUrl?: string
  requestHost?: string
  requestProtocol?: string
}

type BuildTwilioMediaStreamUrlOptions = {
  publicBaseUrl: string
  mediaPath: string
}

type BuildCloudVoiceSessionUpdateOptions = {
  instructions: string
  voice: string
}

type CloudVoiceBridgeRuntimeOptions = {
  apiKey?: string
  endpointUrl: string
  model: string
  instructions: string
  voice: string
  openingLine: string
  vadThreshold: number
  vadSilenceMs: number
  minSpeechChunks: number
}

export function resolveVoicePublicBaseUrl({
  configuredPublicUrl,
  requestHost,
  requestProtocol,
}: ResolveVoicePublicBaseUrlOptions): string {
  if (configuredPublicUrl) {
    const url = new URL(configuredPublicUrl)
    return url.toString().replace(/\/$/, '')
  }

  if (!requestHost) {
    throw new Error('VOICE_PUBLIC_URL is required when the request host is unavailable')
  }

  const protocol = requestProtocol === 'https' ? 'https' : 'http'
  return `${protocol}://${requestHost}`.replace(/\/$/, '')
}

export function buildTwilioMediaStreamUrl({ publicBaseUrl, mediaPath }: BuildTwilioMediaStreamUrlOptions): string {
  const url = new URL(publicBaseUrl)
  url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
  const basePath = url.pathname.replace(/\/$/, '')
  const streamPath = mediaPath.startsWith('/') ? mediaPath : `/${mediaPath}`
  url.pathname = `${basePath}${streamPath}`
  url.search = ''
  url.hash = ''
  return url.toString()
}

export function buildCloudVoiceSessionUpdate({ instructions, voice }: BuildCloudVoiceSessionUpdateOptions) {
  return {
    type: 'session.update',
    session: {
      modalities: ['text', 'audio'],
      instructions,
      voice,
      input_audio_format: 'pcm16',
      output_audio_format: 'pcm16',
      turn_detection: null,
    },
  }
}

function sendXml(response: ServerResponse, statusCode: number, body: string) {
  response.statusCode = statusCode
  response.setHeader('content-type', 'text/xml; charset=utf-8')
  response.end(body)
}

function requestProtocol(request: IncomingMessage) {
  const forwarded = request.headers['x-forwarded-proto']
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim()
  }
  return 'http'
}

function buildRuntimeOptions(env: NodeJS.ProcessEnv): CloudVoiceBridgeRuntimeOptions {
  return {
    apiKey: env.STEPFUN_API_KEY,
    endpointUrl: resolveRealtimeEndpoint(env.VOICE_ENDPOINT).url,
    model: env.VOICE_MODEL || 'step-audio-2',
    instructions:
      env.VOICE_INSTRUCTIONS ||
      '你是一个正在通过真实电话线路对话的 AI 语音助手。回答要自然、简短，并主动说明自己是 AI。',
    voice: env.VOICE_VOICE || 'qingchunshaonv',
    openingLine:
      env.VOICE_OPENING_LINE ||
      '你好，我是一个 AI 语音助手，现在通过电话语音线路和你通话。请问你现在方便简单聊两句吗？',
    vadThreshold: Number(env.VOICE_VAD_THRESHOLD || 600),
    vadSilenceMs: Number(env.VOICE_VAD_SILENCE_MS || 650),
    minSpeechChunks: Number(env.VOICE_MIN_SPEECH_CHUNKS || 8),
  }
}

function sendJson(socket: WebSocket, payload: unknown) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload))
  }
}

function attachTwilioMediaBridge(twilioSocket: WebSocket, options: CloudVoiceBridgeRuntimeOptions) {
  if (!options.apiKey) {
    twilioSocket.close(1011, 'STEPFUN_API_KEY is not set')
    return
  }

  let streamSid: string | undefined
  let upstream: WebSocket | undefined
  let upstreamReady = false
  let sessionUpdated = false
  let openingSent = false
  let responseActive = false
  let mediaClockMs = 0
  let audioChunksSinceCommit = 0
  let vadState: LocalVadState = { heardSpeech: false, lastSpeechAt: 0 }
  const pendingUpstreamEvents: unknown[] = []

  const sendTwilioJson = (payload: unknown) => sendJson(twilioSocket, payload)
  const sendUpstreamJson = (payload: unknown) => {
    if (upstreamReady && upstream?.readyState === WebSocket.OPEN) {
      sendJson(upstream, payload)
    } else {
      pendingUpstreamEvents.push(payload)
    }
  }

  const maybeSendOpening = () => {
    if (!sessionUpdated || !streamSid || openingSent) {
      return
    }
    openingSent = true
    for (const event of buildOpeningLineEvents(options.openingLine)) {
      sendUpstreamJson(event)
    }
  }

  const connectUpstream = () => {
    if (upstream) {
      return
    }

    upstream = new WebSocket(`${options.endpointUrl}?model=${encodeURIComponent(options.model)}`, {
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
      },
    })

    upstream.on('open', () => {
      upstreamReady = true
      sendUpstreamJson(buildCloudVoiceSessionUpdate({ instructions: options.instructions, voice: options.voice }))
      sendUpstreamJson({ type: 'input_audio_buffer.clear' })
      for (const pending of pendingUpstreamEvents.splice(0)) {
        sendJson(upstream as WebSocket, pending)
      }
    })

    upstream.on('message', (message) => {
      let event: { type?: string; delta?: string } | undefined
      try {
        event = JSON.parse(message.toString()) as { type?: string; delta?: string }
      } catch {
        return
      }

      if (event.type === 'session.updated') {
        sessionUpdated = true
        maybeSendOpening()
      } else if (event.type === 'response.created') {
        responseActive = true
      } else if (event.type === 'response.audio.delta' && event.delta && streamSid) {
        sendTwilioJson(buildTwilioMediaMessage(streamSid, stepFunPcm16ToTwilioPayload(event.delta)))
      } else if (event.type === 'response.done' && streamSid) {
        responseActive = false
        sendTwilioJson(buildTwilioMarkMessage(streamSid, `response-${Date.now()}`))
      }
    })

    upstream.on('close', () => {
      upstreamReady = false
      if (twilioSocket.readyState === WebSocket.OPEN) {
        twilioSocket.close()
      }
    })

    upstream.on('error', () => {
      if (twilioSocket.readyState === WebSocket.OPEN) {
        twilioSocket.close(1011, 'StepFun upstream error')
      }
    })
  }

  twilioSocket.on('message', (message) => {
    const event = parseTwilioMediaStreamMessage(message.toString())
    if (event.event === 'start') {
      streamSid = event.streamSid
      connectUpstream()
      maybeSendOpening()
      return
    }

    if (event.event === 'media') {
      const callerPcm = decodeBase64MuLawToPcm16(event.payload)
      const chunkDurationMs = Math.max(1, Math.round((callerPcm.length / 8000) * 1000))
      mediaClockMs += chunkDurationMs

      const rms = calculatePcm16Rms(callerPcm)
      if (responseActive && rms >= options.vadThreshold && streamSid) {
        sendUpstreamJson({ type: 'response.cancel' })
        sendTwilioJson(buildTwilioClearMessage(streamSid))
        responseActive = false
      }

      sendUpstreamJson({
        type: 'input_audio_buffer.append',
        audio: twilioPayloadToStepFunPcm16(event.payload),
      })
      audioChunksSinceCommit += 1

      const nextVadState = updateLocalVad(vadState, {
        now: mediaClockMs,
        rms,
        threshold: options.vadThreshold,
        silenceMs: options.vadSilenceMs,
      })
      vadState = {
        heardSpeech: nextVadState.shouldCommit ? false : nextVadState.heardSpeech,
        lastSpeechAt: nextVadState.shouldCommit ? 0 : nextVadState.lastSpeechAt,
      }

      if (nextVadState.shouldCommit && audioChunksSinceCommit >= options.minSpeechChunks) {
        sendUpstreamJson({ type: 'input_audio_buffer.commit' })
        sendUpstreamJson({ type: 'response.create' })
        audioChunksSinceCommit = 0
      }
      return
    }

    if (event.event === 'stop') {
      upstream?.close()
      twilioSocket.close()
    }
  })

  twilioSocket.on('close', () => {
    upstream?.close()
  })

  twilioSocket.on('error', () => {
    upstream?.close()
  })
}

export function registerCloudVoiceBridge(server: ViteDevServer, env: NodeJS.ProcessEnv = process.env) {
  if (!server.httpServer) {
    return
  }

  const runtimeOptions = buildRuntimeOptions(env)
  const wss = new WebSocketServer({ noServer: true })

  server.middlewares.use((request, response, next) => {
    const host = request.headers.host ?? '127.0.0.1'
    const url = new URL(request.url ?? '/', `http://${host}`)
    if (url.pathname !== TWILIO_INBOUND_PATH) {
      next()
      return
    }

    const publicBaseUrl = resolveVoicePublicBaseUrl({
      configuredPublicUrl: env.VOICE_PUBLIC_URL,
      requestHost: host,
      requestProtocol: requestProtocol(request),
    })
    const streamUrl = buildTwilioMediaStreamUrl({
      publicBaseUrl,
      mediaPath: TWILIO_MEDIA_PATH,
    })
    sendXml(response, 200, buildTwilioConnectStreamTwiml({ streamUrl }))
  })

  server.httpServer.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const host = request.headers.host ?? '127.0.0.1'
    const url = new URL(request.url ?? '/', `http://${host}`)
    if (url.pathname !== TWILIO_MEDIA_PATH) {
      return
    }

    wss.handleUpgrade(request, socket, head, (twilioSocket) => {
      attachTwilioMediaBridge(twilioSocket, runtimeOptions)
    })
  })
}
