import { describe, expect, test } from 'vitest'
import {
  buildTwilioClearMessage,
  buildTwilioConnectStreamTwiml,
  buildTwilioMarkMessage,
  buildTwilioMediaMessage,
  parseTwilioMediaStreamMessage,
} from './twilio-media-stream'

describe('Twilio media stream helpers', () => {
  test('builds TwiML that connects the call to a bidirectional media stream', () => {
    const twiml = buildTwilioConnectStreamTwiml({
      streamUrl: 'wss://voice.example.com/voice/twilio/media?token=a&b=<unsafe>',
    })

    expect(twiml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(twiml).toContain('<Response>')
    expect(twiml).toContain('<Connect>')
    expect(twiml).toContain('<Stream url="wss://voice.example.com/voice/twilio/media?token=a&amp;b=&lt;unsafe&gt;" />')
  })

  test('parses Twilio media stream start and media messages', () => {
    expect(
      parseTwilioMediaStreamMessage(
        JSON.stringify({
          event: 'start',
          streamSid: 'MZ123',
          start: { callSid: 'CA123' },
        }),
      ),
    ).toEqual({
      event: 'start',
      streamSid: 'MZ123',
      callSid: 'CA123',
    })

    expect(
      parseTwilioMediaStreamMessage(
        JSON.stringify({
          event: 'media',
          streamSid: 'MZ123',
          media: { payload: 'abc=' },
        }),
      ),
    ).toEqual({
      event: 'media',
      streamSid: 'MZ123',
      payload: 'abc=',
    })
  })

  test('builds Twilio outbound media, mark, and clear messages', () => {
    expect(buildTwilioMediaMessage('MZ123', 'abc=')).toEqual({
      event: 'media',
      streamSid: 'MZ123',
      media: { payload: 'abc=' },
    })

    expect(buildTwilioMarkMessage('MZ123', 'opening-finished')).toEqual({
      event: 'mark',
      streamSid: 'MZ123',
      mark: { name: 'opening-finished' },
    })

    expect(buildTwilioClearMessage('MZ123')).toEqual({
      event: 'clear',
      streamSid: 'MZ123',
    })
  })
})
