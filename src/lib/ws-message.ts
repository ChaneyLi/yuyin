import type WebSocket from 'ws'

export type ForwardableWsMessage = {
  data: WebSocket.RawData | string
  binary: boolean
}

export function rawWsMessageToText(message: WebSocket.RawData | string): string {
  if (typeof message === 'string') {
    return message
  }

  if (Buffer.isBuffer(message)) {
    return message.toString('utf8')
  }

  if (Array.isArray(message)) {
    return Buffer.concat(message).toString('utf8')
  }

  return Buffer.from(message).toString('utf8')
}

export function normalizeClientMessageForUpstream(
  message: WebSocket.RawData,
  isBinary: boolean,
): ForwardableWsMessage {
  if (isBinary) {
    return { data: message, binary: true }
  }

  return { data: rawWsMessageToText(message), binary: false }
}
