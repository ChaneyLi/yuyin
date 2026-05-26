import { describe, expect, test } from 'vitest'
import {
  buildCloudVoiceSessionUpdate,
  buildTwilioMediaStreamUrl,
  resolveVoicePublicBaseUrl,
} from './cloud-voice-bridge'

describe('cloud voice bridge helpers', () => {
  test('prefers configured public URL when building provider-facing URLs', () => {
    expect(
      resolveVoicePublicBaseUrl({
        configuredPublicUrl: 'https://voice.example.com/root/',
        requestHost: '127.0.0.1:5175',
        requestProtocol: 'http',
      }),
    ).toBe('https://voice.example.com/root')
  })

  test('falls back to forwarded request host when no public URL is configured', () => {
    expect(
      resolveVoicePublicBaseUrl({
        requestHost: 'voice.example.com',
        requestProtocol: 'https',
      }),
    ).toBe('https://voice.example.com')
  })

  test('builds a secure Twilio media stream URL from the public HTTP base URL', () => {
    expect(
      buildTwilioMediaStreamUrl({
        publicBaseUrl: 'https://voice.example.com/root',
        mediaPath: '/voice/twilio/media',
      }),
    ).toBe('wss://voice.example.com/root/voice/twilio/media')
  })

  test('builds the StepFun session update used by phone media bridge calls', () => {
    expect(
      buildCloudVoiceSessionUpdate({
        instructions: '你是电话 AI。',
        voice: 'qingchunshaonv',
      }),
    ).toEqual({
      type: 'session.update',
      session: {
        modalities: ['text', 'audio'],
        instructions: '你是电话 AI。',
        voice: 'qingchunshaonv',
        input_audio_format: 'pcm16',
        output_audio_format: 'pcm16',
        turn_detection: null,
      },
    })
  })
})
