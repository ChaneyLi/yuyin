#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const USAGE = `Usage:
  node scripts/phone-demo-control.mjs check [--device <id>]
  node scripts/phone-demo-control.mjs dial <number> [--device <id>]
  node scripts/phone-demo-control.mjs call <number> [--device <id>]
  node scripts/phone-demo-control.mjs hangup [--device <id>]
  node scripts/phone-demo-control.mjs speaker

Notes:
  dial opens the dialer with ACTION_DIAL and is the safest first test.
  call attempts ACTION_CALL and may be blocked by Android permissions or policy.
  speaker prints manual speakerphone guidance because Android has no stable public ADB speaker toggle.`

export function sanitizePhoneNumber(number) {
  return String(number ?? '').replace(/[^\d+*#,;]/g, '')
}

export function parsePhoneDemoArgs(argv) {
  const args = [...argv]
  let deviceId

  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--device' || args[index] === '-s') {
      deviceId = args[index + 1]
      if (!deviceId) {
        throw new Error('--device requires a value')
      }
      args.splice(index, 2)
      index -= 1
    }
  }

  const [command = 'help', number] = args
  if ((command === 'dial' || command === 'call') && !number) {
    throw new Error(`${command} requires a phone number`)
  }

  return { command, deviceId, number }
}

export function buildPhoneAction({ command, number }) {
  const action =
    command === 'call' ? 'android.intent.action.CALL' : 'android.intent.action.DIAL'
  const cleanNumber = sanitizePhoneNumber(number)
  if (!cleanNumber) {
    throw new Error(`${command} requires a phone number with at least one dialing character`)
  }

  return ['shell', 'am', 'start', '-a', action, '-d', `tel:${encodeURIComponent(cleanNumber)}`]
}

export function buildAdbCommand({ deviceId, adbArgs }) {
  return ['adb', ...(deviceId ? ['-s', deviceId] : []), ...adbArgs]
}

export function formatAdbRunFailure(error) {
  if (error?.code === 'ENOENT') {
    return 'adb was not found. Install Android Platform Tools and make sure adb is in PATH.'
  }
  if (error) {
    return `adb failed to start: ${error.message || String(error)}`
  }
  return 'adb exited without a status code.'
}

function runAdb(adbArgs, deviceId) {
  const [command, ...args] = buildAdbCommand({ deviceId, adbArgs })
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (result.error) {
    console.error(formatAdbRunFailure(result.error))
    return 1
  }
  if (result.stdout) {
    process.stdout.write(result.stdout)
  }
  if (result.stderr) {
    process.stderr.write(result.stderr)
  }
  return result.status ?? 1
}

function printSpeakerGuidance() {
  console.log(`Speakerphone guidance:
- Android does not expose a stable public ADB command for toggling speakerphone.
- For the first demo, turn speakerphone on manually after the call connects.
- If this must be automated later, use Open-AutoGLM or a device-specific UI script as a fallback.`)
}

export function main(argv = process.argv.slice(2)) {
  try {
    const options = parsePhoneDemoArgs(argv)
    if (options.command === 'help' || options.command === '--help' || options.command === '-h') {
      console.log(USAGE)
      return 0
    }
    if (options.command === 'check') {
      return runAdb(['devices', '-l'], options.deviceId)
    }
    if (options.command === 'dial' || options.command === 'call') {
      if (options.command === 'call') {
        console.warn('Warning: ACTION_CALL may be blocked by Android permissions, default dialer policy, or device management.')
      }
      return runAdb(buildPhoneAction(options), options.deviceId)
    }
    if (options.command === 'hangup') {
      return runAdb(['shell', 'input', 'keyevent', 'KEYCODE_ENDCALL'], options.deviceId)
    }
    if (options.command === 'speaker') {
      printSpeakerGuidance()
      return 0
    }

    console.error(`Unknown command: ${options.command}\n\n${USAGE}`)
    return 2
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    console.error(`\n${USAGE}`)
    return 2
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main()
}
