import { describe, expect, test } from 'vitest'
import { buildOpeningLineEvents, buildResponseCreate, buildSessionUpdate } from './session'

describe('session event builders', () => {
  test('omits turn detection for push-to-talk mode so StepFun keeps VAD off', () => {
    const event = buildSessionUpdate({
      instructions: 'hi',
      mode: 'push-to-talk',
      voice: 'qingchunshaonv',
    })

    expect(event.session).not.toHaveProperty('turn_detection')
  })

  test('also omits turn detection for local realtime mode', () => {
    const event = buildSessionUpdate({
      instructions: 'hi',
      mode: 'realtime',
      voice: 'qingchunshaonv',
    })

    expect(event.session).not.toHaveProperty('turn_detection')
  })

  test('uses StepFun realtime minimal response.create event', () => {
    expect(buildResponseCreate()).toEqual({
      type: 'response.create',
    })
  })

  test('builds opening line events as a user prompt followed by a minimal response request', () => {
    expect(buildOpeningLineEvents('你好，这是测试。')).toEqual([
      {
        type: 'conversation.item.create',
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: '请只用语音逐字复述下面这句话，不要添加任何前后缀：\n你好，这是测试。',
            },
          ],
        },
      },
      {
        type: 'response.create',
      },
    ])
  })
})
