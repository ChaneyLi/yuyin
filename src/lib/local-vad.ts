export type LocalVadState = {
  heardSpeech: boolean
  lastSpeechAt: number
}

type LocalVadInput = {
  now: number
  rms: number
  threshold: number
  silenceMs: number
}

export function updateLocalVad(state: LocalVadState, input: LocalVadInput) {
  if (input.rms >= input.threshold) {
    return {
      heardSpeech: true,
      lastSpeechAt: input.now,
      shouldCommit: false,
    }
  }

  return {
    ...state,
    shouldCommit: state.heardSpeech && input.now - state.lastSpeechAt >= input.silenceMs,
  }
}
