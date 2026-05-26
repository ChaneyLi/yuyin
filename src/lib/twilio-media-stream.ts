export type ParsedTwilioMediaStreamMessage =
  | { event: 'connected' }
  | { event: 'start'; streamSid: string; callSid?: string }
  | { event: 'media'; streamSid: string; payload: string }
  | { event: 'mark'; streamSid: string; name?: string }
  | { event: 'stop'; streamSid?: string; callSid?: string }
  | { event: 'unknown'; rawEvent?: string }

function escapeXmlAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function buildTwilioConnectStreamTwiml({ streamUrl }: { streamUrl: string }): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    '  <Connect>',
    `    <Stream url="${escapeXmlAttribute(streamUrl)}" />`,
    '  </Connect>',
    '</Response>',
  ].join('\n')
}

export function parseTwilioMediaStreamMessage(message: string): ParsedTwilioMediaStreamMessage {
  const parsed = JSON.parse(message) as {
    event?: string
    streamSid?: string
    start?: { callSid?: string }
    media?: { payload?: string }
    mark?: { name?: string }
    stop?: { callSid?: string }
  }

  if (parsed.event === 'connected') {
    return { event: 'connected' }
  }

  if (parsed.event === 'start' && parsed.streamSid) {
    return {
      event: 'start',
      streamSid: parsed.streamSid,
      callSid: parsed.start?.callSid,
    }
  }

  if (parsed.event === 'media' && parsed.streamSid && parsed.media?.payload) {
    return {
      event: 'media',
      streamSid: parsed.streamSid,
      payload: parsed.media.payload,
    }
  }

  if (parsed.event === 'mark' && parsed.streamSid) {
    return {
      event: 'mark',
      streamSid: parsed.streamSid,
      name: parsed.mark?.name,
    }
  }

  if (parsed.event === 'stop') {
    return {
      event: 'stop',
      streamSid: parsed.streamSid,
      callSid: parsed.stop?.callSid,
    }
  }

  return { event: 'unknown', rawEvent: parsed.event }
}

export function buildTwilioMediaMessage(streamSid: string, payload: string) {
  return {
    event: 'media',
    streamSid,
    media: { payload },
  }
}

export function buildTwilioMarkMessage(streamSid: string, name: string) {
  return {
    event: 'mark',
    streamSid,
    mark: { name },
  }
}

export function buildTwilioClearMessage(streamSid: string) {
  return {
    event: 'clear',
    streamSid,
  }
}
