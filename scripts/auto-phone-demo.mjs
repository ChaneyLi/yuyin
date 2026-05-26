#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const DEFAULT_OPENING_LINE = '你好，我是一个 AI 语音助手，现在在做电话语音测试。请问你现在方便简单聊两句吗？'
const DEFAULT_AUTOGLM_DIR = '/private/tmp/Open-AutoGLM'
const DEFAULT_PHONE_TASK =
  '请打开电话或通讯录，搜索联系人“李朝阳”，拨打电话。电话接通后打开免提。完成后停止操作。'

const USAGE = `Usage:
  STEPFUN_API_KEY=... BIGMODEL_API_KEY=... node scripts/auto-phone-demo.mjs [options]

Options:
  --autoglm-dir <path>   Open-AutoGLM checkout path. Default: /private/tmp/Open-AutoGLM
  --device <id>          ADB device id. Default: first connected device
  --contact <name>       Contact name for prompt text. Default: 李朝阳
  --opening <text>       First line spoken by AI after model connects
  --task <text>          Full AutoGLM task override
  --browser <name>       Browser to open: chrome or default. Default: chrome
  --no-preheat           Do not pre-open Chrome and connect StepFun before dialing
  --call-gate-timeout-ms <ms>
                         ADB OFFHOOK + speakerphone gate timeout. Default: 120000
  --frontend-ready-timeout-ms <ms>
                         Browser preheat ready timeout. Default: 30000
  --frontend-listening-timeout-ms <ms>
                         Time to wait for Chrome to enter listening after opening. Default: 30000
  --hangup-timeout-ms <ms>
                         Time to wait for phone hangup after listening starts. Default: 600000
  --no-wait-for-hangup   Do not treat phone hangup as the natural completion point
  --open-on-call-ready   Open when AutoGLM logs that the call is connected and speaker is on
  --open-after-autoglm-exit
                         Legacy fallback: open only after AutoGLM exits successfully
  --open-before-call     Open the voice page before AutoGLM runs. Useful only for web debugging
  --no-open              Print the local URL but do not open the browser
  --skip-autoglm         Start the web demo only
  --help                 Show this help`

export function validateAutoDemoEnv(env, options = { runAutoGlm: true }) {
  if (!env.STEPFUN_API_KEY) {
    throw new Error('STEPFUN_API_KEY is required')
  }
  if (options.runAutoGlm !== false && !env.BIGMODEL_API_KEY) {
    throw new Error('BIGMODEL_API_KEY is required')
  }
}

export function buildDemoUrl({ baseUrl, openingLine, startPaused = true }) {
  const url = new URL(baseUrl)
  url.searchParams.set('demo', 'phone-auto')
  url.searchParams.set('autoConnect', '1')
  url.searchParams.set('autoListen', '1')
  url.searchParams.set('opening', openingLine)
  if (startPaused) {
    url.searchParams.set('startPaused', '1')
  }
  return url.toString()
}

export function buildViteCommand() {
  return {
    command: 'npm',
    args: ['run', 'dev'],
  }
}

export function resolveAutoGlmPython(autoGlmDir, exists = existsSync) {
  const venvPython = `${autoGlmDir}/.venv/bin/python`
  return exists(venvPython) ? venvPython : 'python3'
}

export function buildAutoGlmCommand({
  autoGlmDir,
  deviceId,
  contactName = '李朝阳',
  task,
  maxSteps = '60',
}) {
  const resolvedTask =
    task ||
    `请打开电话或通讯录，搜索联系人“${contactName}”，拨打电话。电话接通后打开免提。完成后停止操作。`

  return {
    command: resolveAutoGlmPython(autoGlmDir),
    args: [
      'main.py',
      '--base-url',
      'https://open.bigmodel.cn/api/paas/v4',
      '--model',
      'autoglm-phone',
      ...(deviceId ? ['--device-id', deviceId] : []),
      '--max-steps',
      maxSteps,
      resolvedTask,
    ],
    cwd: autoGlmDir,
    env: {
      PHONE_AGENT_API_KEY: '***',
      PHONE_AGENT_BASE_URL: 'https://open.bigmodel.cn/api/paas/v4',
      PHONE_AGENT_MODEL: 'autoglm-phone',
    },
  }
}

export function parseAutoDemoArgs(argv) {
  const options = {
    autoGlmDir: DEFAULT_AUTOGLM_DIR,
    baseUrl: 'http://127.0.0.1:5174/',
    contactName: '李朝阳',
    openingLine: DEFAULT_OPENING_LINE,
    task: DEFAULT_PHONE_TASK,
    browser: 'chrome',
    preheatBrowser: true,
    waitForAdbOffhook: true,
    callGateTimeoutMs: 120000,
    frontendReadyTimeoutMs: 30000,
    frontendListeningTimeoutMs: 30000,
    hangupTimeoutMs: 600000,
    waitForHangupCompletion: true,
    pollIntervalMs: 1000,
    openBrowser: true,
    openBeforeCall: false,
    openOnCallReady: false,
    runAutoGlm: true,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      return { ...options, help: true }
    }
    if (arg === '--autoglm-dir') {
      options.autoGlmDir = argv[++index]
    } else if (arg === '--device') {
      options.deviceId = argv[++index]
    } else if (arg === '--contact') {
      options.contactName = argv[++index]
      options.task = undefined
    } else if (arg === '--opening') {
      options.openingLine = argv[++index]
    } else if (arg === '--task') {
      options.task = argv[++index]
    } else if (arg === '--browser') {
      options.browser = argv[++index]
      if (!['chrome', 'default'].includes(options.browser)) {
        throw new Error(`Unsupported browser: ${options.browser}`)
      }
    } else if (arg === '--no-preheat') {
      options.preheatBrowser = false
    } else if (arg === '--call-gate-timeout-ms') {
      options.callGateTimeoutMs = Number(argv[++index])
    } else if (arg === '--frontend-ready-timeout-ms') {
      options.frontendReadyTimeoutMs = Number(argv[++index])
    } else if (arg === '--frontend-listening-timeout-ms') {
      options.frontendListeningTimeoutMs = Number(argv[++index])
    } else if (arg === '--hangup-timeout-ms') {
      options.hangupTimeoutMs = Number(argv[++index])
    } else if (arg === '--no-wait-for-hangup') {
      options.waitForHangupCompletion = false
    } else if (arg === '--open-on-call-ready') {
      options.openOnCallReady = true
    } else if (arg === '--open-after-autoglm-exit') {
      options.openOnCallReady = false
    } else if (arg === '--open-before-call') {
      options.openBeforeCall = true
    } else if (arg === '--no-open') {
      options.openBrowser = false
    } else if (arg === '--skip-autoglm') {
      options.runAutoGlm = false
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }

  return options
}

export function shouldOpenDemoBeforeAutoGlm({ runAutoGlm, openBeforeCall }) {
  return !runAutoGlm || openBeforeCall
}

export function shouldPreheatDemoBeforeAutoGlm({ openBrowser, runAutoGlm, openBeforeCall, preheatBrowser }) {
  return Boolean(openBrowser && runAutoGlm && !openBeforeCall && preheatBrowser)
}

export function buildAdbCallStateCommand(deviceId) {
  return {
    command: 'adb',
    args: [...(deviceId ? ['-s', deviceId] : []), 'shell', 'dumpsys', 'telephony.registry'],
  }
}

export function buildAdbSpeakerStateCommand(deviceId) {
  return {
    command: 'adb',
    args: [...(deviceId ? ['-s', deviceId] : []), 'shell', 'dumpsys', 'audio'],
  }
}

export function buildAdbTelecomStateCommand(deviceId) {
  return {
    command: 'adb',
    args: [...(deviceId ? ['-s', deviceId] : []), 'shell', 'dumpsys', 'telecom'],
  }
}

export function parseAndroidCallState(output) {
  if (/\bCALL_STATE_OFFHOOK\b/i.test(output)) {
    return 'offhook'
  }
  const matches = [...output.matchAll(/\bmCallState=(\d)\b/g)]
  const states = matches.map((match) => Number(match[1]))
  if (states.includes(2)) {
    return 'offhook'
  }
  if (states.includes(1)) {
    return 'ringing'
  }
  if (states.includes(0)) {
    return 'idle'
  }
  return 'unknown'
}

export function isAndroidCallOffhook(output) {
  return parseAndroidCallState(output) === 'offhook'
}

export function isAndroidSpeakerphoneOn(output) {
  return /Active communication device:[^\n]*type:speaker\b/i.test(output) || /Current state:[^\n]*SpeakerRoute\b/i.test(output)
}

export function isLatestTelecomCallActiveOnSpeaker(output) {
  const callSections = output
    .split(/(?=CallTC@\d+\s+\[)/)
    .filter((section) => /^CallTC@\d+\s+\[/.test(section.trim()))
  const latestCall = callSections.at(-1) || ''
  return /SET_ACTIVE\b/.test(latestCall) && /AUDIO_ROUTE_SPEAKER\b/.test(latestCall) && !/SET_DISCONNECTED\b/.test(latestCall)
}

export function isLatestTelecomCallDisconnected(output) {
  const callSections = output
    .split(/(?=CallTC@\d+\s+\[)/)
    .filter((section) => /^CallTC@\d+\s+\[/.test(section.trim()))
  const latestCall = callSections.at(-1) || ''
  return /SET_DISCONNECTED\b/.test(latestCall)
}

export function shouldCompletePhoneDemoAfterHangup({ openingTriggered, listeningStarted, phoneDisconnected }) {
  return Boolean(openingTriggered && listeningStarted && phoneDisconnected)
}

export function isAutoGlmCallReadyMessage(message) {
  const normalized = message.toLowerCase()
  const speakerPending =
    /(?:等待|准备|尝试|正在|需要)[\s\S]{0,12}(?:打开|开启)[\s\S]{0,12}(?:免提|扬声器)/.test(normalized) ||
    /(?:免提|扬声器)[\s\S]{0,20}(?:未打开|未开启|没有打开|没有开启|待打开)/.test(normalized)
  if (speakerPending) {
    return false
  }
  const taskPlanning =
    /(?:用户要求|任务|需要|让我|步骤|首先|然后|后)[\s\S]{0,80}(?:电话接通后|通话接通后)[\s\S]{0,30}(?:打开|开启)[\s\S]{0,12}(?:免提|扬声器)/.test(
      normalized,
    )
  if (taskPlanning) {
    return false
  }
  const callConnected =
    /(?:电话|通话)[\s\S]{0,40}(?:已接通|已经接通|接通|通话中|正在通话)/.test(normalized) ||
    /(?:已接通|已经接通|接通)[\s\S]{0,40}(?:电话|通话)/.test(normalized) ||
    /(?:call|phone)[\s\S]{0,40}(?:connected|answered|active)/.test(normalized)
  const speakerOn =
    /(?:免提|扬声器)[\s\S]{0,40}(?:已打开|已经打开|打开了|打开|已开启|已经开启|开启了|开启|开了|on|enabled)/.test(
      normalized,
    ) ||
    /(?:打开|开启)[\s\S]{0,40}(?:免提|扬声器)/.test(normalized) ||
    /(?:speaker|speakerphone)[\s\S]{0,40}(?:on|enabled)/.test(normalized)
  return callConnected && speakerOn
}

export function shouldOpenDemoOnAutoGlmMessage(message, { openBrowser, openBeforeCall, openOnCallReady }) {
  return Boolean(openBrowser && !openBeforeCall && openOnCallReady !== false && isAutoGlmCallReadyMessage(message))
}

export function buildOpenUrlCommand(url, browser = 'chrome') {
  if (browser === 'default') {
    return {
      command: 'open',
      args: [url],
    }
  }
  if (browser === 'chrome') {
    return {
      command: 'open',
      args: ['-a', 'Google Chrome', url],
    }
  }
  throw new Error(`Unsupported browser: ${browser}`)
}

function pipeChild(name, child, { onOutput } = {}) {
  child.stdout?.on('data', (chunk) => {
    const text = chunk.toString('utf8')
    process.stdout.write(`[${name}] ${text}`)
    onOutput?.(text)
  })
  child.stderr?.on('data', (chunk) => {
    const text = chunk.toString('utf8')
    process.stderr.write(`[${name}] ${text}`)
    onOutput?.(text)
  })
}

function spawnCommand({ command, args, cwd, env }) {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return child
}

function runCommandCapture({ command, args, cwd, env }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
    })
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
    })
    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) {
        resolve(stdout)
        return
      }
      reject(new Error(`${command} ${args.join(' ')} exited with code ${code}: ${stderr || stdout}`))
    })
  })
}

function openUrl(url, browser) {
  const { command, args } = buildOpenUrlCommand(url, browser)
  return spawn(command, args, { stdio: 'ignore' })
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function controlUrl(baseUrl, pathname) {
  return new URL(pathname, baseUrl).toString()
}

async function readPhoneDemoStatus(baseUrl) {
  const response = await fetch(controlUrl(baseUrl, '/api/phone-demo/status'))
  if (!response.ok) {
    throw new Error(`phone demo status returned HTTP ${response.status}`)
  }
  return response.json()
}

async function waitForPhoneDemoStatus(baseUrl, expectedStatus, { timeoutMs, pollIntervalMs }) {
  const startedAt = Date.now()
  let lastStatus = 'unknown'
  while (Date.now() - startedAt <= timeoutMs) {
    const status = await readPhoneDemoStatus(baseUrl)
    lastStatus = status.status || 'unknown'
    if (lastStatus === expectedStatus) {
      return status
    }
    await sleep(pollIntervalMs)
  }
  throw new Error(`Timed out waiting for phone demo frontend status "${expectedStatus}". Last status: ${lastStatus}`)
}

async function triggerPhoneDemoOpening(baseUrl) {
  const response = await fetch(controlUrl(baseUrl, '/api/phone-demo/opening'), { method: 'POST' })
  if (!response.ok) {
    throw new Error(`phone demo opening trigger returned HTTP ${response.status}`)
  }
}

async function waitForAdbPhoneGate({ deviceId, timeoutMs, pollIntervalMs }) {
  const startedAt = Date.now()
  let lastCallState = 'unknown'
  let latestTelecomCallReady = false
  while (Date.now() - startedAt <= timeoutMs) {
    const [callOutput, telecomOutput] = await Promise.all([
      runCommandCapture(buildAdbCallStateCommand(deviceId)),
      runCommandCapture(buildAdbTelecomStateCommand(deviceId)),
    ])
    lastCallState = parseAndroidCallState(callOutput)
    latestTelecomCallReady = isLatestTelecomCallActiveOnSpeaker(telecomOutput)
    if (lastCallState === 'offhook' && latestTelecomCallReady) {
      return { callState: lastCallState, speakerOn: true }
    }
    await sleep(pollIntervalMs)
  }
  throw new Error(`Timed out waiting for ADB phone gate. Last callState=${lastCallState}, latestTelecomCallReady=${latestTelecomCallReady}`)
}

async function waitForAdbPhoneHangup({ deviceId, timeoutMs, pollIntervalMs }) {
  const startedAt = Date.now()
  let lastCallState = 'unknown'
  let latestTelecomCallDisconnected = false
  while (Date.now() - startedAt <= timeoutMs) {
    const [callOutput, telecomOutput] = await Promise.all([
      runCommandCapture(buildAdbCallStateCommand(deviceId)),
      runCommandCapture(buildAdbTelecomStateCommand(deviceId)),
    ])
    lastCallState = parseAndroidCallState(callOutput)
    latestTelecomCallDisconnected = isLatestTelecomCallDisconnected(telecomOutput)
    if (lastCallState === 'idle' && latestTelecomCallDisconnected) {
      return { callState: lastCallState, disconnected: true }
    }
    await sleep(pollIntervalMs)
  }
  throw new Error(`Timed out waiting for phone hangup. Last callState=${lastCallState}, latestTelecomCallDisconnected=${latestTelecomCallDisconnected}`)
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const options = parseAutoDemoArgs(argv)
  if (options.help) {
    console.log(USAGE)
    return 0
  }
  validateAutoDemoEnv(env, { runAutoGlm: options.runAutoGlm })

  if (options.runAutoGlm && !existsSync(options.autoGlmDir)) {
    throw new Error(`Open-AutoGLM directory not found: ${options.autoGlmDir}`)
  }

  const vite = buildViteCommand()
  const viteChild = spawnCommand({
    ...vite,
    env: { STEPFUN_API_KEY: env.STEPFUN_API_KEY },
  })
  pipeChild('vite', viteChild)

  const shouldPreheat = shouldPreheatDemoBeforeAutoGlm(options)
  const demoUrl = buildDemoUrl({
    baseUrl: options.baseUrl,
    openingLine: options.openingLine,
    startPaused: shouldPreheat,
  })
  console.log(`Phone auto demo URL: ${demoUrl}`)

  let demoOpened = false
  const openDemoOnce = (message) => {
    if (!options.openBrowser || demoOpened) {
      return
    }
    demoOpened = true
    console.log(message)
    openUrl(demoUrl, options.browser)
  }

  await new Promise((resolve) => setTimeout(resolve, 2500))
  if (shouldPreheat) {
    openDemoOnce('Preheating Chrome voice demo and connecting StepFun before dialing.')
    await waitForPhoneDemoStatus(options.baseUrl, 'frontend-ready', {
      timeoutMs: options.frontendReadyTimeoutMs,
      pollIntervalMs: 500,
    })
    console.log('Phone demo frontend is connected and waiting for the ADB call gate.')
  } else if (options.openBrowser && shouldOpenDemoBeforeAutoGlm(options)) {
    openDemoOnce('Opening the voice demo before AutoGLM as requested.')
  }

  let autoGlmChild
  const stop = () => {
    viteChild.kill('SIGTERM')
    autoGlmChild?.kill('SIGTERM')
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)

  if (options.runAutoGlm) {
    const autoGlm = buildAutoGlmCommand({
      autoGlmDir: options.autoGlmDir,
      deviceId: options.deviceId,
      contactName: options.contactName,
      task: options.task,
    })
    autoGlmChild = spawnCommand({
      command: autoGlm.command,
      args: autoGlm.args,
      cwd: autoGlm.cwd,
      env: {
        PHONE_AGENT_API_KEY: env.BIGMODEL_API_KEY,
        PHONE_AGENT_BASE_URL: autoGlm.env.PHONE_AGENT_BASE_URL,
        PHONE_AGENT_MODEL: autoGlm.env.PHONE_AGENT_MODEL,
      },
    })
    let autoGlmOutputBuffer = ''
    const handleAutoGlmOutput = (text) => {
      autoGlmOutputBuffer = `${autoGlmOutputBuffer}${text}`.slice(-4000)
      if (shouldOpenDemoOnAutoGlmMessage(autoGlmOutputBuffer, options)) {
        openDemoOnce('AutoGLM reported that the call is connected and speaker is on. Opening the voice demo now.')
      }
    }
    pipeChild('autoglm', autoGlmChild, { onOutput: handleAutoGlmOutput })

    if (shouldPreheat && options.waitForAdbOffhook) {
      console.log('Waiting for Android CALL_STATE_OFFHOOK and speakerphone route before triggering the AI opening line.')
      await waitForAdbPhoneGate({
        deviceId: options.deviceId,
        timeoutMs: options.callGateTimeoutMs,
        pollIntervalMs: options.pollIntervalMs,
      })
      console.log('ADB phone gate passed. Triggering the AI opening line in the preheated Chrome page.')
      await triggerPhoneDemoOpening(options.baseUrl)
      if (options.waitForHangupCompletion) {
        await waitForPhoneDemoStatus(options.baseUrl, 'listening-started', {
          timeoutMs: options.frontendListeningTimeoutMs,
          pollIntervalMs: 500,
        })
        console.log('Phone demo frontend entered continuous listening. Waiting for phone hangup to complete the flow.')
        await waitForAdbPhoneHangup({
          deviceId: options.deviceId,
          timeoutMs: options.hangupTimeoutMs,
          pollIntervalMs: options.pollIntervalMs,
        })
        console.log('Phone hangup detected after AI opening and listening. Phone auto demo completed.')
        stop()
        return 0
      }
    }
  }

  const exitCode = await new Promise((resolve) => {
    if (!autoGlmChild) {
      viteChild.on('exit', (code) => resolve(code ?? 0))
      return
    }
    autoGlmChild.on('exit', (code) => {
      const exitCode = code ?? 0
      if (exitCode === 0 && options.openBrowser && !options.openBeforeCall && !options.openOnCallReady) {
        openDemoOnce('AutoGLM completed the phone setup. Opening the voice demo now so the AI opening line starts after the call is ready.')
      } else if (exitCode === 0 && options.openBrowser && !demoOpened && options.openOnCallReady) {
        console.log('AutoGLM exited before a call-ready speakerphone log was detected. The voice demo was not opened.')
      }
      console.log(`AutoGLM exited with code ${exitCode}. Keeping the voice demo server running; press Ctrl-C to stop.`)
      resolve(exitCode)
    })
  })
  return exitCode
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error))
      console.error(`\n${USAGE}`)
      process.exitCode = 1
    })
}
