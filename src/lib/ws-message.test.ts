import { describe, expect, test } from 'vitest'
import { normalizeClientMessageForUpstream, rawWsMessageToText } from './ws-message'

describe('rawWsMessageToText', () => {
  test('keeps text websocket messages as text', () => {
    expect(rawWsMessageToText('{"type":"session.created"}')).toBe('{"type":"session.created"}')
  })

  test('converts Buffer websocket messages to text', () => {
    expect(rawWsMessageToText(Buffer.from('{"type":"session.created"}'))).toBe(
      '{"type":"session.created"}',
    )
  })

  test('converts chunked Buffer websocket messages to text', () => {
    expect(rawWsMessageToText([Buffer.from('{"type":'), Buffer.from('"session.created"}')])).toBe(
      '{"type":"session.created"}',
    )
  })

  test('forwards text frames as strings so upstream receives JSON text', () => {
    expect(normalizeClientMessageForUpstream(Buffer.from('{"type":"session.update"}'), false)).toEqual({
      data: '{"type":"session.update"}',
      binary: false,
    })
  })

  test('preserves binary frames as binary payloads', () => {
    const data = Buffer.from([1, 2, 3])
    expect(normalizeClientMessageForUpstream(data, true)).toEqual({
      data,
      binary: true,
    })
  })
})
