import { describe, expect, test } from 'vitest'
import { defaultPhoneOpeningLine } from './auto-demo'
import { buildManualCallOpeningLineRequest } from './call-start'

describe('buildManualCallOpeningLineRequest', () => {
  test('starts manual realtime calls with the AI opening line before listening', () => {
    expect(buildManualCallOpeningLineRequest()).toEqual({
      openingLine: defaultPhoneOpeningLine,
      listenAfterOpening: true,
    })
  })

  test('allows a caller-provided opening line while still listening afterwards', () => {
    expect(buildManualCallOpeningLineRequest('你好，这是手动测试。')).toEqual({
      openingLine: '你好，这是手动测试。',
      listenAfterOpening: true,
    })
  })
})
