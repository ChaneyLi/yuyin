import { describe, expect, test } from 'vitest'
import {
  buildAdbCommand,
  buildPhoneAction,
  formatAdbRunFailure,
  parsePhoneDemoArgs,
  sanitizePhoneNumber,
} from './phone-demo-control.mjs'

describe('sanitizePhoneNumber', () => {
  test('keeps dialing characters and removes visual separators', () => {
    expect(sanitizePhoneNumber('+86 138-0013-8000')).toBe('+8613800138000')
    expect(sanitizePhoneNumber('400 800 1234,1#')).toBe('4008001234,1#')
  })
})

describe('parsePhoneDemoArgs', () => {
  test('parses device id before dial command', () => {
    expect(parsePhoneDemoArgs(['--device', 'abc123', 'dial', '10086'])).toEqual({
      command: 'dial',
      deviceId: 'abc123',
      number: '10086',
    })
  })

  test('rejects direct call without a number', () => {
    expect(() => parsePhoneDemoArgs(['call'])).toThrow('call requires a phone number')
  })
})

describe('buildPhoneAction', () => {
  test('builds ACTION_DIAL with encoded tel URI', () => {
    expect(buildPhoneAction({ command: 'dial', number: '+86 138-0013-8000' })).toEqual([
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.DIAL',
      '-d',
      'tel:%2B8613800138000',
    ])
  })

  test('builds ACTION_CALL with encoded tel URI', () => {
    expect(buildPhoneAction({ command: 'call', number: '10086' })).toEqual([
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.CALL',
      '-d',
      'tel:10086',
    ])
  })
})

describe('buildAdbCommand', () => {
  test('adds selected device id before adb subcommand', () => {
    expect(buildAdbCommand({ deviceId: 'abc123', adbArgs: ['shell', 'input', 'keyevent', 'KEYCODE_ENDCALL'] })).toEqual([
      'adb',
      '-s',
      'abc123',
      'shell',
      'input',
      'keyevent',
      'KEYCODE_ENDCALL',
    ])
  })
})

describe('formatAdbRunFailure', () => {
  test('explains missing adb executable', () => {
    expect(formatAdbRunFailure({ code: 'ENOENT' })).toContain('adb was not found')
  })
})
