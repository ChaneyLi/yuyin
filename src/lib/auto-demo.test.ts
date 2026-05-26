import { describe, expect, test } from 'vitest'
import { parseAutoDemoOptions } from './auto-demo'

describe('parseAutoDemoOptions', () => {
  test('returns disabled options when mode is absent', () => {
    expect(parseAutoDemoOptions(new URLSearchParams())).toEqual({
      enabled: false,
      autoConnect: false,
      autoListenAfterOpening: false,
      waitForStartSignal: false,
      openingLine: '',
    })
  })

  test('parses phone auto demo options without API keys', () => {
    const params = new URLSearchParams({
      demo: 'phone-auto',
      autoConnect: '1',
      autoListen: '1',
      opening: '你好，我是 AI。',
      apiKey: 'must-not-leak',
    })

    expect(parseAutoDemoOptions(params)).toEqual({
      enabled: true,
      autoConnect: true,
      autoListenAfterOpening: true,
      waitForStartSignal: false,
      openingLine: '你好，我是 AI。',
    })
  })

  test('uses a safe default opening line', () => {
    const params = new URLSearchParams({ demo: 'phone-auto' })

    expect(parseAutoDemoOptions(params).openingLine).toBe('你好，我是一个 AI 语音助手，现在在做电话语音测试。请问你现在方便简单聊两句吗？')
  })

  test('supports preheated phone demo sessions that wait for an external start signal', () => {
    const params = new URLSearchParams({
      demo: 'phone-auto',
      autoConnect: '1',
      autoListen: '1',
      startPaused: '1',
    })

    expect(parseAutoDemoOptions(params)).toMatchObject({
      enabled: true,
      autoConnect: true,
      autoListenAfterOpening: true,
      waitForStartSignal: true,
    })
  })
})
