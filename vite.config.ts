import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import WebSocket, { WebSocketServer } from 'ws'
import { normalizeCloseCode } from './src/lib/ws-close-code'
import { resolveRealtimeEndpoint } from './src/lib/realtime-endpoint'
import { resolveProxyApiKey } from './src/lib/proxy-auth'
import { registerCloudVoiceBridge } from './src/lib/cloud-voice-bridge'
import {
  normalizeClientMessageForUpstream,
  rawWsMessageToText,
  type ForwardableWsMessage,
} from './src/lib/ws-message'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'stepfun-realtime-proxy',
      configureServer(server) {
        if (!server.httpServer) {
          return
        }

        registerCloudVoiceBridge(server)

        const phoneDemoClients = new Set<{ write: (chunk: string) => void }>()
        let phoneDemoState: { status: string; message?: string; updatedAt?: string } = { status: 'idle' }

        const sendJson = (response: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void }, statusCode: number, payload: unknown) => {
          response.statusCode = statusCode
          response.setHeader('content-type', 'application/json')
          response.end(JSON.stringify(payload))
        }

        const readJsonBody = async (request: NodeJS.ReadableStream) => {
          const chunks: Buffer[] = []
          for await (const chunk of request) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
          }
          if (chunks.length === 0) {
            return {}
          }
          return JSON.parse(Buffer.concat(chunks).toString('utf8')) as { status?: string; message?: string }
        }

        const sendPhoneDemoEvent = (event: string, payload: unknown) => {
          const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`
          for (const client of phoneDemoClients) {
            client.write(message)
          }
        }

        server.middlewares.use(async (request, response, next) => {
          const host = request.headers.host ?? '127.0.0.1'
          const url = new URL(request.url ?? '/', `http://${host}`)
          if (!url.pathname.startsWith('/api/phone-demo/')) {
            next()
            return
          }

          if (request.method === 'GET' && url.pathname === '/api/phone-demo/status') {
            sendJson(response, 200, phoneDemoState)
            return
          }

          if (request.method === 'POST' && url.pathname === '/api/phone-demo/status') {
            try {
              const body = await readJsonBody(request)
              phoneDemoState = {
                status: body.status || 'unknown',
                message: body.message,
                updatedAt: new Date().toISOString(),
              }
              sendJson(response, 200, phoneDemoState)
            } catch (error) {
              sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) })
            }
            return
          }

          if (request.method === 'GET' && url.pathname === '/api/phone-demo/events') {
            response.statusCode = 200
            response.setHeader('content-type', 'text/event-stream')
            response.setHeader('cache-control', 'no-cache')
            response.setHeader('connection', 'keep-alive')
            response.write(`event: hello\ndata: ${JSON.stringify(phoneDemoState)}\n\n`)
            phoneDemoClients.add(response)
            request.on('close', () => {
              phoneDemoClients.delete(response)
            })
            return
          }

          if (request.method === 'POST' && url.pathname === '/api/phone-demo/opening') {
            sendPhoneDemoEvent('opening', { at: new Date().toISOString() })
            sendJson(response, 200, { ok: true })
            return
          }

          sendJson(response, 404, { error: 'unknown phone demo endpoint' })
        })

        const wss = new WebSocketServer({ noServer: true })

        server.httpServer.on('upgrade', (request, socket, head) => {
          const host = request.headers.host ?? '127.0.0.1'
          const url = new URL(request.url ?? '/', `http://${host}`)
          if (url.pathname !== '/api/realtime') {
            return
          }

          wss.handleUpgrade(request, socket, head, (client) => {
            const model = url.searchParams.get('model') || 'step-audio-2'
            const endpoint = resolveRealtimeEndpoint(url.searchParams.get('endpoint'))
            attachRealtimeProxy(client, model, endpoint.url)
          })
        })
      },
    },
  ],
})

function attachRealtimeProxy(client: WebSocket, model: string, endpointUrl: string) {
  let upstream: WebSocket | undefined
  let authenticated = false
  let sawSessionCreated = false
  const pendingMessages: ForwardableWsMessage[] = []
  let audioAppendCount = 0
  const authTimer = setTimeout(() => {
    if (!authenticated) {
      client.close(4001, 'Missing proxy.auth event')
    }
  }, 10000)

  const sendClientJson = (payload: unknown) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(payload))
    }
  }

  const sendProxyLog = (message: string) => {
    sendClientJson({ type: 'proxy.log', message })
  }

  client.on('message', (message, isBinary) => {
    if (!authenticated) {
      try {
        const event = JSON.parse(message.toString()) as { type?: string; apiKey?: string }
        if (event.type !== 'proxy.auth' || !event.apiKey) {
          client.close(4002, 'First message must be proxy.auth')
          return
        }

        const apiKey = resolveProxyApiKey({
          clientApiKey: event.apiKey,
          envApiKey: process.env.STEPFUN_API_KEY,
        })
        authenticated = true
        clearTimeout(authTimer)
        upstream = new WebSocket(
          `${endpointUrl}?model=${encodeURIComponent(model)}`,
          {
            headers: {
              Authorization: `Bearer ${apiKey}`,
            },
          },
        )

        upstream.on('open', () => {
          sendProxyLog(`upstream.open ${new URL(endpointUrl).host} model=${model}`)
          sendClientJson({ type: 'proxy.ready' })
          for (const pending of pendingMessages.splice(0)) {
            upstream?.send(pending.data, { binary: pending.binary })
          }
        })

        upstream.on('message', (upstreamMessage) => {
          if (client.readyState === WebSocket.OPEN) {
            const textMessage = rawWsMessageToText(upstreamMessage)
            try {
              const event = JSON.parse(textMessage) as { type?: string }
              sendProxyLog(`upstream.event ${event.type || 'unknown'}`)
              if (event.type === 'session.created') {
                sawSessionCreated = true
              }
            } catch {
              // Upstream messages are normally JSON; binary messages are forwarded unchanged.
              sendProxyLog('upstream.binary')
            }
            client.send(textMessage)
          }
        })

        upstream.on('error', (error) => {
          sendProxyLog(`upstream.error ${error.message}`)
          sendClientJson({ type: 'proxy.error', message: error.message })
        })

        upstream.on('unexpected-response', (_request, response) => {
          sendProxyLog(`upstream.unexpected_response ${response.statusCode}`)
          sendClientJson({
            type: 'proxy.error',
            message: `StepFun WebSocket 握手被拒绝，HTTP ${response.statusCode}。401 通常表示 API key 无效、已撤销、格式错误，或当前 key 没有所选模型权限。`,
          })
        })

        upstream.on('close', (code, reason) => {
          sendProxyLog(`upstream.close code=${code} reason=${reason.toString() || 'empty'}`)
          if (client.readyState === WebSocket.OPEN) {
            if (!sawSessionCreated) {
              client.send(
                JSON.stringify({
                  type: 'proxy.error',
                  message: `StepFun upstream closed before creating a session. code=${code} reason=${reason.toString() || 'empty'}`,
                }),
                () => client.close(normalizeCloseCode(code), reason.toString()),
              )
              return
            }
            client.close(normalizeCloseCode(code), reason.toString())
          }
        })
      } catch {
        client.close(4003, 'Invalid proxy auth payload')
      }
      return
    }

    if (upstream?.readyState === WebSocket.OPEN) {
      const upstreamMessage = normalizeClientMessageForUpstream(message, isBinary)
      try {
        const event = JSON.parse(rawWsMessageToText(message)) as { type?: string }
        if (event.type === 'input_audio_buffer.append') {
          audioAppendCount += 1
          if (audioAppendCount === 1 || audioAppendCount % 50 === 0) {
            sendProxyLog(`client.audio_append count=${audioAppendCount}`)
          }
        } else {
          sendProxyLog(`client.event ${event.type || 'unknown'}`)
        }
      } catch {
        sendProxyLog('client.binary')
      }
      upstream.send(upstreamMessage.data, { binary: upstreamMessage.binary })
    } else {
      sendProxyLog('client.message_queued')
      pendingMessages.push(normalizeClientMessageForUpstream(message, isBinary))
    }
  })

  client.on('close', () => {
    clearTimeout(authTimer)
    upstream?.close()
  })

  client.on('error', () => {
    clearTimeout(authTimer)
    upstream?.close()
  })
}
