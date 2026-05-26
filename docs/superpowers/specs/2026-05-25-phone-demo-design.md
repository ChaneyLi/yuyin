# Android Phone AI Demo Design

## Goal

Build a first demo that combines this project's existing StepFun Realtime voice lab with an Android phone controlled from the computer. The demo should prove that the computer can start a phone call and that the AI voice loop can participate in the call through an external audio path.

This is a demo path, not the production telephone-media architecture.

## Scope

In scope:

- Control an Android phone from the computer with ADB.
- Start a phone call using Android dial/call intents.
- Hang up a phone call using ADB key events.
- Document how to route audio between phone and computer for the demo.
- Keep the existing browser StepFun Realtime conversation loop as the AI voice engine.

Out of scope for this phase:

- Cloud communication numbers.
- SIP trunk, Asterisk, or FreeSWITCH.
- Capturing Android internal call audio directly.
- Injecting audio into the phone call at Android system level.
- Automatic outbound calling at scale.
- Compliance workflows beyond documentation of risks and required safeguards.

## Current Project Fit

The current project already provides:

- Browser microphone capture.
- PCM16/24k conversion for StepFun Realtime.
- A local WebSocket proxy that adds StepFun authorization.
- Realtime AI audio playback from `response.audio.delta`.
- Local VAD for turn-based continuous conversation.

The demo should reuse those pieces unchanged where possible. The first implementation should avoid changing the realtime protocol unless the phone demo exposes a specific need.

## Architecture

```text
Computer
  -> ADB phone control script
  -> Android phone dialer/call screen

Computer browser voice lab
  -> local StepFun proxy
  -> StepFun Realtime API
  -> browser audio output
  -> phone call audio path

Remote caller audio
  -> phone speaker/audio output
  -> computer microphone/audio input
  -> browser voice lab
```

The phone control layer and AI voice layer are intentionally separate:

- Phone control starts, stops, and optionally prepares the call UI.
- The existing web app handles AI listening, generation, VAD, and playback.
- Audio routing is handled by hardware or OS audio devices in the demo.

## Components

### Phone Control Script

Create a script under `scripts/` that supports:

- `check`: show connected ADB devices and basic readiness.
- `dial <number>`: open the dialer with the phone number using `ACTION_DIAL`.
- `call <number>`: attempt direct call using `ACTION_CALL`, with a clear warning that permissions and device policy may block it.
- `hangup`: send `KEYCODE_ENDCALL`.
- `speaker`: best-effort speakerphone helper if a stable ADB/UI method is available; otherwise document manual speakerphone use.

The script should prefer deterministic ADB commands first. Open-AutoGLM can be a later fallback when device UI differences make direct commands insufficient.

### Frontend Demo Mode

First phase can work without UI changes. If the phone demo needs clearer guidance, add a small "phone demo" section to the existing UI that:

- Shows the demo checklist.
- Reminds the user to select the correct microphone and output device.
- Links to the phone demo documentation.

Audio input/output device selection is useful but not required for the first checkpoint.

### Documentation

Add a demo guide that covers:

- Android setup: enable developer options, USB debugging, trust the computer.
- ADB readiness check.
- Dial/hangup commands.
- Recommended audio routing options:
  - phone on speaker near computer microphone,
  - wired audio interface,
  - virtual audio device,
  - Bluetooth audio path if latency is acceptable.
- Known risks: echo, feedback, latency, model hearing its own voice, legal/compliance requirements.

## Data And Control Flow

1. User starts the local web app.
2. User connects the web app to StepFun Realtime.
3. User prepares audio routing between phone and computer.
4. User runs the phone control script to dial the target number.
5. After the call connects, user starts continuous conversation in the web app.
6. Remote caller speech enters the computer input path and is sent to StepFun.
7. StepFun audio output plays from the computer and reaches the phone call audio path.
8. User stops the web conversation and hangs up through the script or the phone UI.

## Error Handling

- If no ADB device is connected, print `adb devices` guidance.
- If multiple devices are connected, require a device id or print a clear message.
- If `ACTION_CALL` fails, recommend `ACTION_DIAL` plus manual or UI-assisted confirmation.
- If call audio loops back into the browser, recommend headphones, lower speaker volume, or virtual audio routing.
- If the browser cannot access the microphone, reuse the existing media error guidance.

## Testing

Manual verification is enough for the first demo:

- Run the phone script with no device and confirm it fails clearly.
- Run `check` with one connected device and confirm it lists the device.
- Run `dial` with a safe test number and confirm the phone opens the dialer.
- Run `hangup` during or after a call screen and confirm it does not crash.
- Run the existing frontend tests to ensure the voice lab still builds and core audio/session helpers are untouched.

## Next Steps After Demo

If the demo proves valuable:

1. Add browser input/output device selection.
2. Add UI buttons that call a local phone-control endpoint instead of requiring terminal commands.
3. Evaluate whether Open-AutoGLM is needed as a UI fallback for speakerphone and vendor-specific dialer flows.
4. Start a separate production design for cloud communication or SIP media bridging.
