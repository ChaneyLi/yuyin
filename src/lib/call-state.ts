export type VoiceStatus = 'idle' | 'proxy-auth' | 'connecting' | 'ready' | 'recording' | 'thinking' | 'error'

type CanStartVoiceCaptureOptions = {
  status: VoiceStatus
  connected: boolean
  force?: boolean
}

export function canStartVoiceCapture({ status, connected, force = false }: CanStartVoiceCaptureOptions) {
  if (status === 'ready') {
    return true
  }

  return force && connected && status === 'thinking'
}
