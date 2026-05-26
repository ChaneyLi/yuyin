# Android Phone AI Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a first Android phone demo path that controls dialing/hangup over ADB and documents how to use the existing StepFun voice lab as the AI side of the call.

**Architecture:** Keep phone control separate from the browser realtime voice loop. Add one small ESM Node script under `scripts/` for ADB control, focused tests for command construction and argument parsing, and a project guide under `docs/`.

**Tech Stack:** Node.js ESM, Vitest, Android ADB, existing Vite/React StepFun voice lab.

---

## Files

- Create: `scripts/phone-demo-control.mjs`  
  CLI for `check`, `dial`, `call`, `hangup`, and `speaker` helper commands.
- Create: `scripts/phone-demo-control.test.mjs`  
  Vitest coverage for parsing and generated ADB command arguments.
- Create: `docs/phone-demo.md`  
  Operator guide for Android setup, ADB commands, audio routing, and risks.
- Modify: `package.json`  
  Add convenience scripts for phone demo commands.
- Modify: `docs/phone-ai-architecture.md`  
  Link to the new phone demo guide.

## Task 1: Phone Control CLI Tests

**Files:**
- Create: `scripts/phone-demo-control.test.mjs`

- [ ] **Step 1: Write failing tests for command construction**

```javascript
import { describe, expect, test } from 'vitest'
import {
  buildAdbCommand,
  buildPhoneAction,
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
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- scripts/phone-demo-control.test.mjs`

Expected: FAIL because `scripts/phone-demo-control.mjs` does not exist.

## Task 2: Phone Control CLI Implementation

**Files:**
- Create: `scripts/phone-demo-control.mjs`

- [ ] **Step 1: Implement minimal exported helpers and CLI**

```javascript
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

function runAdb(adbArgs, deviceId) {
  const [command, ...args] = buildAdbCommand({ deviceId, adbArgs })
  const result = spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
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
```

- [ ] **Step 2: Run focused tests to verify GREEN**

Run: `npm test -- scripts/phone-demo-control.test.mjs`

Expected: PASS for all phone demo control tests.

## Task 3: Package Scripts

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Add phone demo convenience scripts**

Add these scripts under `scripts`:

```json
"phone:check": "node scripts/phone-demo-control.mjs check",
"phone:dial": "node scripts/phone-demo-control.mjs dial",
"phone:call": "node scripts/phone-demo-control.mjs call",
"phone:hangup": "node scripts/phone-demo-control.mjs hangup",
"phone:speaker": "node scripts/phone-demo-control.mjs speaker"
```

- [ ] **Step 2: Run package-level validation**

Run: `npm test -- scripts/phone-demo-control.test.mjs`

Expected: PASS.

Run: `node scripts/phone-demo-control.mjs --help`

Expected: prints usage and exits 0.

## Task 4: Phone Demo Guide

**Files:**
- Create: `docs/phone-demo.md`
- Modify: `docs/phone-ai-architecture.md`

- [ ] **Step 1: Add the operator guide**

Write `docs/phone-demo.md` with these sections:

- Goal and boundaries.
- Hardware/software checklist.
- Android setup.
- ADB command examples.
- Audio routing options.
- Demo runbook.
- Troubleshooting.
- Safety and compliance notes.

- [ ] **Step 2: Link the guide from architecture doc**

Add a sentence near the phone demo section in `docs/phone-ai-architecture.md` pointing to `docs/phone-demo.md`.

- [ ] **Step 3: Verify documentation references**

Run: `rg -n "phone-demo|phone:check|ACTION_DIAL|电话 Demo" docs package.json`

Expected: references appear in the new guide, architecture doc, and package scripts.

## Task 5: Final Verification

**Files:**
- Verify all changed files.

- [ ] **Step 1: Run full test suite**

Run: `npm test`

Expected: all tests pass.

- [ ] **Step 2: Run build**

Run: `npm run build`

Expected: TypeScript and Vite build complete successfully.

- [ ] **Step 3: Verify CLI help**

Run: `node scripts/phone-demo-control.mjs --help`

Expected: usage text prints.

- [ ] **Step 4: Verify no git repo assumption**

Run: `git status --short`

Expected: this may fail with `not a git repository`; if so, report that version status is unavailable in this workspace.
