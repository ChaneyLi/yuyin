import { describe, expect, test } from 'vitest'
import {
  buildAutoGlmCommand,
  buildAdbCallStateCommand,
  buildAdbSpeakerStateCommand,
  buildAdbTelecomStateCommand,
  buildDemoUrl,
  buildOpenUrlCommand,
  buildViteCommand,
  isAutoGlmCallReadyMessage,
  isAndroidCallOffhook,
  isLatestTelecomCallDisconnected,
  isLatestTelecomCallActiveOnSpeaker,
  isAndroidSpeakerphoneOn,
  parseAndroidCallState,
  parseAutoDemoArgs,
  shouldCompletePhoneDemoAfterHangup,
  resolveAutoGlmPython,
  shouldOpenDemoOnAutoGlmMessage,
  shouldOpenDemoBeforeAutoGlm,
  shouldPreheatDemoBeforeAutoGlm,
  validateAutoDemoEnv,
} from './auto-phone-demo.mjs'

describe('validateAutoDemoEnv', () => {
  test('requires both runtime keys', () => {
    expect(() => validateAutoDemoEnv({})).toThrow('STEPFUN_API_KEY is required')
    expect(() => validateAutoDemoEnv({ STEPFUN_API_KEY: 'step' })).toThrow('BIGMODEL_API_KEY is required')
  })

  test('does not require BigModel key when AutoGLM is skipped', () => {
    expect(() => validateAutoDemoEnv({ STEPFUN_API_KEY: 'step' }, { runAutoGlm: false })).not.toThrow()
  })
})

describe('buildDemoUrl', () => {
  test('builds auto phone demo URL without API keys', () => {
    const url = buildDemoUrl({
      baseUrl: 'http://127.0.0.1:5174/',
      openingLine: '你好，我是 AI。',
    })

    expect(url).toBe('http://127.0.0.1:5174/?demo=phone-auto&autoConnect=1&autoListen=1&opening=%E4%BD%A0%E5%A5%BD%EF%BC%8C%E6%88%91%E6%98%AF+AI%E3%80%82&startPaused=1')
    expect(url).not.toContain('key')
  })
})

describe('buildViteCommand', () => {
  test('uses npm run dev for the local proxy server', () => {
    expect(buildViteCommand()).toEqual({
      command: 'npm',
      args: ['run', 'dev'],
    })
  })
})

describe('buildAutoGlmCommand', () => {
  test('uses Open-AutoGLM environment key instead of apikey argument', () => {
    const command = buildAutoGlmCommand({
      autoGlmDir: '/tmp/Open-AutoGLM',
      deviceId: 'device-1',
      contactName: '李朝阳',
      task: '拨打电话',
    })

    expect(command).toEqual({
      command: '/tmp/Open-AutoGLM/.venv/bin/python',
      args: [
        'main.py',
        '--base-url',
        'https://open.bigmodel.cn/api/paas/v4',
        '--model',
        'autoglm-phone',
        '--device-id',
        'device-1',
        '--max-steps',
        '60',
        '拨打电话',
      ],
      cwd: '/tmp/Open-AutoGLM',
      env: {
        PHONE_AGENT_API_KEY: '***',
        PHONE_AGENT_BASE_URL: 'https://open.bigmodel.cn/api/paas/v4',
        PHONE_AGENT_MODEL: 'autoglm-phone',
      },
    })
    expect(command.args).not.toContain('--apikey')
  })
})

describe('parseAutoDemoArgs', () => {
  test('does not open before AutoGLM by default', () => {
    expect(parseAutoDemoArgs([]).openBeforeCall).toBe(false)
  })

  test('preheats Chrome and waits for ADB call gate by default', () => {
    expect(parseAutoDemoArgs([])).toMatchObject({
      browser: 'chrome',
      preheatBrowser: true,
      waitForAdbOffhook: true,
      waitForHangupCompletion: true,
      frontendListeningTimeoutMs: 30000,
      hangupTimeoutMs: 600000,
    })
  })

  test('allows the old debug order explicitly', () => {
    expect(parseAutoDemoArgs(['--open-before-call']).openBeforeCall).toBe(true)
  })

  test('parses Chrome and call-ready opening options', () => {
    expect(parseAutoDemoArgs(['--browser', 'chrome', '--open-on-call-ready'])).toMatchObject({
      browser: 'chrome',
      openOnCallReady: true,
    })
  })

  test('parses hangup completion timeout options', () => {
    expect(
      parseAutoDemoArgs([
        '--frontend-listening-timeout-ms',
        '12000',
        '--hangup-timeout-ms',
        '45000',
        '--no-wait-for-hangup',
      ]),
    ).toMatchObject({
      frontendListeningTimeoutMs: 12000,
      hangupTimeoutMs: 45000,
      waitForHangupCompletion: false,
    })
  })
})

describe('shouldPreheatDemoBeforeAutoGlm', () => {
  test('preheats the voice page before AutoGLM in the default full demo', () => {
    expect(
      shouldPreheatDemoBeforeAutoGlm({
        openBrowser: true,
        runAutoGlm: true,
        openBeforeCall: false,
        preheatBrowser: true,
      }),
    ).toBe(true)
  })

  test('does not preheat when browser opening is disabled', () => {
    expect(
      shouldPreheatDemoBeforeAutoGlm({
        openBrowser: false,
        runAutoGlm: true,
        openBeforeCall: false,
        preheatBrowser: true,
      }),
    ).toBe(false)
  })
})

describe('shouldOpenDemoBeforeAutoGlm', () => {
  test('does not open the StepFun page before the phone call in the default full demo', () => {
    expect(shouldOpenDemoBeforeAutoGlm({ runAutoGlm: true, openBeforeCall: false })).toBe(false)
  })

  test('opens before AutoGLM for web-only and explicit debug flows', () => {
    expect(shouldOpenDemoBeforeAutoGlm({ runAutoGlm: false, openBeforeCall: false })).toBe(true)
    expect(shouldOpenDemoBeforeAutoGlm({ runAutoGlm: true, openBeforeCall: true })).toBe(true)
  })
})

describe('shouldOpenDemoOnAutoGlmMessage', () => {
  test('opens when AutoGLM confirms the call is connected and speaker is on', () => {
    expect(
      shouldOpenDemoOnAutoGlmMessage('电话已接通（通话时间显示为00:03）\n5. 打开了免提功能', {
        openBrowser: true,
        openBeforeCall: false,
        openOnCallReady: true,
      }),
    ).toBe(true)
  })

  test('does not open for disabled, early, or incomplete states', () => {
    expect(
      shouldOpenDemoOnAutoGlmMessage('电话已接通并且免提已经打开', {
        openBrowser: false,
        openBeforeCall: false,
        openOnCallReady: true,
      }),
    ).toBe(false)
    expect(
      shouldOpenDemoOnAutoGlmMessage('电话已接通并且免提已经打开', {
        openBrowser: true,
        openBeforeCall: true,
        openOnCallReady: true,
      }),
    ).toBe(false)
    expect(
      shouldOpenDemoOnAutoGlmMessage('电话已接通，等待打开免提', {
        openBrowser: true,
        openBeforeCall: false,
        openOnCallReady: true,
      }),
    ).toBe(false)
  })
})

describe('ADB phone gate helpers', () => {
  test('builds selected-device call state and audio route commands', () => {
    expect(buildAdbCallStateCommand('device-1')).toEqual({
      command: 'adb',
      args: ['-s', 'device-1', 'shell', 'dumpsys', 'telephony.registry'],
    })
    expect(buildAdbSpeakerStateCommand()).toEqual({
      command: 'adb',
      args: ['shell', 'dumpsys', 'audio'],
    })
    expect(buildAdbTelecomStateCommand('device-1')).toEqual({
      command: 'adb',
      args: ['-s', 'device-1', 'shell', 'dumpsys', 'telecom'],
    })
  })

  test('parses Android offhook call state from telephony registry', () => {
    expect(parseAndroidCallState('Phone Id=0\n    mCallState=0')).toBe('idle')
    expect(parseAndroidCallState('Phone Id=0\n    mCallState=1')).toBe('ringing')
    expect(parseAndroidCallState('Phone Id=0\n    mCallState=2')).toBe('offhook')
    expect(isAndroidCallOffhook('last known state:\n  mCallState=2')).toBe(true)
  })

  test('detects current speakerphone route from dumpsys audio', () => {
    expect(
      isAndroidSpeakerphoneOn(
        'Active communication device: AudioDeviceAttributes: role:output type:speaker addr: name:V2207A',
      ),
    ).toBe(true)
    expect(
      isAndroidSpeakerphoneOn(
        'Active communication device: AudioDeviceAttributes: role:output type:earpiece addr: name:V2207A',
      ),
    ).toBe(false)
  })

  test('requires the latest telecom call to be active and on speaker', () => {
    const previousCall = `CallTC@12 [2026年5月25日 18:43:35](MO - outgoing)
    SET_DIALING
    AUDIO_ROUTE_SPEAKER
    SET_ACTIVE
    SET_DISCONNECTED`
    const dialingCall = `CallTC@13 [2026年5月26日 10:19:25](MO - outgoing)
    SET_DIALING
    AUDIO_ROUTE_SPEAKER`
    const activeSpeakerCall = `CallTC@14 [2026年5月26日 10:20:25](MO - outgoing)
    SET_DIALING
    AUDIO_ROUTE_SPEAKER
    SET_ACTIVE`

    expect(isLatestTelecomCallActiveOnSpeaker(`${previousCall}\n${dialingCall}`)).toBe(false)
    expect(isLatestTelecomCallActiveOnSpeaker(`${previousCall}\n${activeSpeakerCall}`)).toBe(true)
    expect(isLatestTelecomCallActiveOnSpeaker(`${previousCall}\n${activeSpeakerCall}\nSET_DISCONNECTED`)).toBe(false)
  })

  test('detects latest telecom call disconnection', () => {
    const activeCall = `CallTC@14 [2026年5月26日 10:20:25](MO - outgoing)
    SET_DIALING
    AUDIO_ROUTE_SPEAKER
    SET_ACTIVE`
    const disconnectedCall = `CallTC@15 [2026年5月26日 10:48:20](MO - outgoing)
    SET_DIALING
    AUDIO_ROUTE_SPEAKER
    SET_ACTIVE
    SET_DISCONNECTED`

    expect(isLatestTelecomCallDisconnected(`${activeCall}`)).toBe(false)
    expect(isLatestTelecomCallDisconnected(`${activeCall}\n${disconnectedCall}`)).toBe(true)
  })
})

describe('phone demo completion boundary', () => {
  test('completes only after opening, listening, and phone hangup all happened', () => {
    expect(
      shouldCompletePhoneDemoAfterHangup({
        openingTriggered: true,
        listeningStarted: true,
        phoneDisconnected: true,
      }),
    ).toBe(true)
    expect(
      shouldCompletePhoneDemoAfterHangup({
        openingTriggered: false,
        listeningStarted: true,
        phoneDisconnected: true,
      }),
    ).toBe(false)
    expect(
      shouldCompletePhoneDemoAfterHangup({
        openingTriggered: true,
        listeningStarted: false,
        phoneDisconnected: true,
      }),
    ).toBe(false)
    expect(
      shouldCompletePhoneDemoAfterHangup({
        openingTriggered: true,
        listeningStarted: true,
        phoneDisconnected: false,
      }),
    ).toBe(false)
  })
})

describe('buildOpenUrlCommand', () => {
  test('opens default browser by default', () => {
    expect(buildOpenUrlCommand('http://127.0.0.1:5174/', 'default')).toEqual({
      command: 'open',
      args: ['http://127.0.0.1:5174/'],
    })
  })

  test('opens Google Chrome when requested', () => {
    expect(buildOpenUrlCommand('http://127.0.0.1:5174/', 'chrome')).toEqual({
      command: 'open',
      args: ['-a', 'Google Chrome', 'http://127.0.0.1:5174/'],
    })
  })
})

describe('isAutoGlmCallReadyMessage', () => {
  test('detects the AutoGLM message that the call is connected and speaker is on', () => {
    expect(isAutoGlmCallReadyMessage('电话已经接通并且免提功能已经打开')).toBe(true)
    expect(isAutoGlmCallReadyMessage('电话已接通（通话时间显示为00:03）\\n5. 打开了免提功能')).toBe(true)
  })

  test('does not trigger on dialing or contact search messages', () => {
    expect(isAutoGlmCallReadyMessage('电话正在拨号中')).toBe(false)
    expect(isAutoGlmCallReadyMessage('搜索并找到了联系人')).toBe(false)
  })

  test('does not trigger on AutoGLM task or planning text before actions complete', () => {
    expect(
      isAutoGlmCallReadyMessage(`用户要求：
1. 打开电话或通讯录
2. 搜索联系人"李朝阳"
3. 拨打电话
4. 电话接通后打开免提
5. 完成后停止操作`),
    ).toBe(false)

    expect(isAutoGlmCallReadyMessage('等待电话接通，然后打开免提')).toBe(false)
  })
})

describe('resolveAutoGlmPython', () => {
  test('uses project venv python when present', () => {
    expect(resolveAutoGlmPython('/tmp/Open-AutoGLM', (path) => path.endsWith('/.venv/bin/python'))).toBe(
      '/tmp/Open-AutoGLM/.venv/bin/python',
    )
  })

  test('falls back to python3', () => {
    expect(resolveAutoGlmPython('/tmp/Open-AutoGLM', () => false)).toBe('python3')
  })
})
