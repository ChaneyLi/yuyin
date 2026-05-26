export type RealtimeEvent = {
  type: string
  delta?: string
  message?: string
  error?: unknown
  response?: unknown
  [key: string]: unknown
}

type RealtimeHandlers = {
  onEvent: (event: RealtimeEvent) => void
  onStatus: (status: string) => void
}

export class StepRealtimeClient {
  private socket: WebSocket | null = null
  private hadError = false

  connect(apiKey: string, model: string, endpoint: string, handlers: RealtimeHandlers) {
    this.disconnect()
    this.hadError = false
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const params = new URLSearchParams({ model, endpoint })
    const url = `${scheme}://${window.location.host}/api/realtime?${params.toString()}`
    this.socket = new WebSocket(url)

    this.socket.addEventListener('open', () => {
      handlers.onStatus('proxy-auth')
      this.send({ type: 'proxy.auth', apiKey })
    })

    this.socket.addEventListener('message', (message) => {
      const event = JSON.parse(message.data) as RealtimeEvent
      if (event.type === 'proxy.error' || event.type === 'error') {
        this.hadError = true
      }
      handlers.onEvent(event)
    })

    this.socket.addEventListener('close', () => {
      if (!this.hadError) {
        handlers.onStatus('disconnected')
      }
    })

    this.socket.addEventListener('error', () => {
      this.hadError = true
      handlers.onStatus('error')
    })
  }

  send(payload: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload))
    }
  }

  disconnect() {
    this.socket?.close()
    this.socket = null
  }

  get isOpen() {
    return this.socket?.readyState === WebSocket.OPEN
  }
}
