import {
  Activity,
  Cable,
  Gauge,
  KeyRound,
  Loader2,
  Mic,
  Radio,
  RefreshCw,
  Settings,
  Shield,
  Square,
  Trash2,
  Unplug,
  Volume2,
  Waves,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { base64ToPcm16, mediaDeviceOptions, MicrophonePcmStreamer, Pcm16StreamPlayer, type AudioDeviceOption } from './lib/audio'
import { parseAutoDemoOptions } from './lib/auto-demo'
import { buildManualCallOpeningLineRequest } from './lib/call-start'
import { canStartVoiceCapture, VoiceStatus } from './lib/call-state'
import { buildEventLogKey } from './lib/event-log'
import { LocalVadState, updateLocalVad } from './lib/local-vad'
import { formatMediaError } from './lib/media-error'
import { envStepfunApiKeySentinel } from './lib/proxy-auth'
import { endpointOptions } from './lib/realtime-endpoint'
import { RealtimeEvent, StepRealtimeClient } from './lib/realtime'
import { buildOpeningLineEvents, buildResponseCreate, buildSessionUpdate, ConversationMode } from './lib/session'

type Status = VoiceStatus

type Metrics = {
  responseCreatedMs?: number
  firstTextMs?: number
  firstAudioMs?: number
  doneMs?: number
  audioBytes: number
}

type LogEntry = {
  id: number
  type: string
  at: string
}

const statusText: Record<Status, string> = {
  idle: '未连接',
  'proxy-auth': '本地代理鉴权中',
  connecting: '连接模型中',
  ready: '已连接',
  recording: '录音中',
  thinking: '等待回复',
  error: '连接异常',
}

const defaultInstructions = '你是一个自然、简洁、有亲和力的中文语音助手。回答时像真人对话，不要太长。'

export default function App() {
  const autoDemoOptions = useMemo(() => parseAutoDemoOptions(new URLSearchParams(window.location.search)), [])
  const [apiKey, setApiKey] = useState(autoDemoOptions.enabled ? envStepfunApiKeySentinel : '')
  const [model, setModel] = useState('step-audio-2')
  const [endpoint, setEndpoint] = useState('cn')
  const [conversationMode, setConversationMode] = useState<ConversationMode>('realtime')
  const [voice, setVoice] = useState('qingchunshaonv')
  const [instructions, setInstructions] = useState(defaultInstructions)
  const [status, setStatus] = useState<Status>('idle')
  const [assistantText, setAssistantText] = useState('')
  const [eventLog, setEventLog] = useState<LogEntry[]>([])
  const [metrics, setMetrics] = useState<Metrics>({ audioBytes: 0 })
  const [error, setError] = useState('')
  const [inputDeviceId, setInputDeviceId] = useState('')
  const [outputDeviceId, setOutputDeviceId] = useState('')
  const [inputDevices, setInputDevices] = useState<AudioDeviceOption[]>([{ deviceId: '', label: '系统默认' }])
  const [outputDevices, setOutputDevices] = useState<AudioDeviceOption[]>([{ deviceId: '', label: '系统默认' }])
  const [audioDeviceError, setAudioDeviceError] = useState('')

  const clientRef = useRef(new StepRealtimeClient())
  const recorderRef = useRef(new MicrophonePcmStreamer())
  const playerRef = useRef(new Pcm16StreamPlayer())
  const responseStartedAtRef = useRef<number | null>(null)
  const connectionTimerRef = useRef<number | null>(null)
  const responseTimerRef = useRef<number | null>(null)
  const statusRef = useRef<Status>('idle')
  const connectedRef = useRef(false)
  const audioChunkCountRef = useRef(0)
  const autoCommitInProgressRef = useRef(false)
  const conversationModeRef = useRef<ConversationMode>('realtime')
  const listeningRequestedRef = useRef(false)
  const micActiveRef = useRef(false)
  const sessionUpdateSentRef = useRef(false)
  const autoConnectStartedRef = useRef(false)
  const openingLineStartedRef = useRef(false)
  const openingLineInProgressRef = useRef(false)
  const openingLineShouldListenAfterRef = useRef(false)
  const vadStateRef = useRef<LocalVadState>({ heardSpeech: false, lastSpeechAt: 0 })
  const logIdRef = useRef(0)

  const isConnected = status === 'ready' || status === 'recording' || status === 'thinking'
  const canRecord = status === 'ready'
  const canConnect = apiKey.trim().length > 0 && !isConnected && status !== 'proxy-auth' && status !== 'connecting'
  const phoneModeActive = conversationMode === 'realtime' && (status === 'recording' || status === 'thinking')
  const micButtonDisabled = conversationMode === 'realtime' ? !canRecord && !phoneModeActive : !canRecord && status !== 'recording'
  const micButtonLabel =
    conversationMode === 'realtime'
      ? phoneModeActive
        ? '结束通话'
        : '开始通话'
      : status === 'recording'
        ? '停止录音并发送'
        : '开始录音'
  const micButtonTitle =
    conversationMode === 'realtime'
      ? phoneModeActive
        ? '通话中'
        : '点击开始连续通话'
      : status === 'recording'
        ? '正在收音'
        : '点击开始说话'

  const metricRows = useMemo(
    () => [
      ['首字', metrics.firstTextMs, 'ms'],
      ['首个音频包', metrics.firstAudioMs, 'ms'],
      ['完成', metrics.doneMs, 'ms'],
      ['音频字节', metrics.audioBytes || undefined, 'B'],
    ],
    [metrics],
  )

  useEffect(() => {
    conversationModeRef.current = conversationMode
  }, [conversationMode])

  function pushLog(type: string, message?: string) {
    logIdRef.current += 1
    const label = message ? `${type}: ${message}` : type
    setEventLog((entries) =>
      [
        { id: logIdRef.current, type: label, at: new Date().toLocaleTimeString() },
        ...entries,
      ].slice(0, 36),
    )
  }

  function reportPhoneDemoStatus(statusName: string, message?: string) {
    if (!autoDemoOptions.enabled || !autoDemoOptions.waitForStartSignal) {
      return
    }
    void fetch('/api/phone-demo/status', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: statusName, message }),
    }).catch(() => {
      // The control endpoint only exists in the local Vite demo server.
    })
  }

  async function refreshAudioDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setAudioDeviceError('当前浏览器不支持读取音频设备列表。')
      return
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setInputDevices(mediaDeviceOptions(devices, 'audioinput', '输入设备'))
      setOutputDevices(mediaDeviceOptions(devices, 'audiooutput', '输出设备'))
      setAudioDeviceError('')
    } catch (deviceError) {
      setAudioDeviceError(deviceError instanceof Error ? `无法读取音频设备：${deviceError.message}` : '无法读取音频设备。')
    }
  }

  async function refreshAudioDevicesWithPermission() {
    let permissionStream: MediaStream | null = null
    try {
      permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      await refreshAudioDevices()
    } catch (deviceError) {
      setAudioDeviceError(formatMediaError(deviceError))
    } finally {
      permissionStream?.getTracks().forEach((track) => track.stop())
    }
  }

  async function selectOutputDevice(deviceId: string) {
    setOutputDeviceId(deviceId)
    try {
      await playerRef.current.setOutputDevice(deviceId)
      setAudioDeviceError('')
    } catch (deviceError) {
      setAudioDeviceError(deviceError instanceof Error ? deviceError.message : '无法切换输出设备。')
    }
  }

  function clearConnectionTimer() {
    if (connectionTimerRef.current) {
      window.clearTimeout(connectionTimerRef.current)
      connectionTimerRef.current = null
    }
  }

  function clearResponseTimer() {
    if (responseTimerRef.current) {
      window.clearTimeout(responseTimerRef.current)
      responseTimerRef.current = null
    }
  }

  function updateStatus(nextStatus: Status) {
    statusRef.current = nextStatus
    setStatus(nextStatus)
  }

  function startResponseTimer() {
    clearResponseTimer()
    responseTimerRef.current = window.setTimeout(() => {
      updateStatus('ready')
      setError('已经提交音频并请求回复，但 20 秒内没有收到 response.created。请看事件流中是否有 response.error；如果没有，优先检查输入音频采样率和模型权限。')
    }, 20000)
  }

  function startConnectionTimer() {
    clearConnectionTimer()
    connectedRef.current = false
    connectionTimerRef.current = window.setTimeout(() => {
      if (connectedRef.current) {
        return
      }
      updateStatus('error')
      setError('连接模型超时。常见原因：上游平台选错、API key 无效或已暴露后被禁用、账号没有 step-audio-2 权限、网络无法连到所选 StepFun 域名。请切换上游平台或换 key 后重试。')
      clientRef.current.disconnect()
    }, 15000)
  }

  function sendSessionUpdate() {
    if (sessionUpdateSentRef.current) {
      return
    }
    sessionUpdateSentRef.current = true
    clientRef.current.send(
      buildSessionUpdate({
        instructions,
        mode: conversationMode,
        voice,
      }),
    )
  }

  function commitAndRequestResponse() {
    clientRef.current.send({ type: 'input_audio_buffer.commit' })
    clientRef.current.send(buildResponseCreate())
  }

  function startOpeningLine(
    openingLine: string,
    options: { listenAfterOpening: boolean; markAutoStarted?: boolean },
  ) {
    if (openingLineInProgressRef.current || !openingLine) {
      return false
    }
    if (options.markAutoStarted && openingLineStartedRef.current) {
      return false
    }
    if (options.markAutoStarted) {
      openingLineStartedRef.current = true
    }
    openingLineShouldListenAfterRef.current = options.listenAfterOpening
    listeningRequestedRef.current = options.listenAfterOpening
    openingLineInProgressRef.current = true
    responseStartedAtRef.current = performance.now()
    startResponseTimer()
    setAssistantText('')
    setMetrics({ audioBytes: 0 })
    updateStatus('thinking')
    for (const event of buildOpeningLineEvents(openingLine)) {
      clientRef.current.send(event)
    }
    return true
  }

  function handleRealtimeEvent(event: RealtimeEvent) {
    pushLog(event.type, typeof event.message === 'string' ? event.message : undefined)

    if (event.type === 'proxy.log') {
      return
    }

    if (event.type === 'proxy.ready') {
      setError('')
      updateStatus('connecting')
      return
    }

    if (event.type === 'proxy.error' || event.type === 'error') {
      clearConnectionTimer()
      connectedRef.current = false
      updateStatus('error')
      setError(event.message || JSON.stringify(event.error ?? event))
      return
    }

    if (event.type === 'session.created') {
      setError('')
      sendSessionUpdate()
      return
    }

    if (event.type === 'session.updated') {
      connectedRef.current = true
      clearConnectionTimer()
      updateStatus('ready')
      setError('')
      if (autoDemoOptions.enabled && autoDemoOptions.autoConnect) {
        if (autoDemoOptions.waitForStartSignal) {
          reportPhoneDemoStatus('frontend-ready')
          return
        }
        window.setTimeout(() => {
          startOpeningLine(autoDemoOptions.openingLine, {
            listenAfterOpening: autoDemoOptions.autoListenAfterOpening,
            markAutoStarted: true,
          })
        }, 200)
      }
      return
    }

    const startedAt = responseStartedAtRef.current

    if (event.type === 'response.created' && startedAt) {
      clearResponseTimer()
      setMetrics((current) => ({ ...current, responseCreatedMs: Math.round(performance.now() - startedAt) }))
    }

    if (event.type === 'input_audio_buffer.speech_stopped') {
      responseStartedAtRef.current = performance.now()
      updateStatus('thinking')
    }

    if (event.type === 'response.text.delta' && typeof event.delta === 'string') {
      if (startedAt) {
        setMetrics((current) => ({
          ...current,
          firstTextMs: current.firstTextMs ?? Math.round(performance.now() - startedAt),
        }))
      }
      setAssistantText((text) => `${text}${event.delta}`)
    }

    if (event.type === 'response.audio_transcript.delta' && typeof event.delta === 'string') {
      setAssistantText((text) => (text.includes(event.delta ?? '') ? text : `${text}${event.delta}`))
    }

    if (event.type === 'response.audio.delta' && typeof event.delta === 'string') {
      if (startedAt) {
        setMetrics((current) => ({
          ...current,
          firstAudioMs: current.firstAudioMs ?? Math.round(performance.now() - startedAt),
          audioBytes: current.audioBytes + base64ToPcm16(event.delta ?? '').byteLength,
        }))
      }
      void playerRef.current.appendBase64(event.delta).catch((playbackError) => {
        setAudioDeviceError(playbackError instanceof Error ? playbackError.message : '无法播放模型音频。')
      })
    }

    if (event.type === 'response.done') {
      clearResponseTimer()
      if (startedAt) {
        setMetrics((current) => ({ ...current, doneMs: Math.round(performance.now() - startedAt) }))
      }
      autoCommitInProgressRef.current = false
      if (openingLineInProgressRef.current) {
        openingLineInProgressRef.current = false
        const shouldListenAfterOpening = openingLineShouldListenAfterRef.current
        openingLineShouldListenAfterRef.current = false
        reportPhoneDemoStatus('opening-done')
        updateStatus('ready')
        if (shouldListenAfterOpening && listeningRequestedRef.current) {
          window.setTimeout(() => {
            if (connectedRef.current && listeningRequestedRef.current) {
              void startRecording({ force: true })
            }
          }, Math.max(350, Math.min(playerRef.current.getRemainingPlaybackMs() + 150, 5000)))
        }
        return
      }
      if (listeningRequestedRef.current && conversationModeRef.current === 'realtime') {
        updateStatus('ready')
        const resumeDelayMs = Math.max(350, Math.min(playerRef.current.getRemainingPlaybackMs() + 150, 5000))
        window.setTimeout(() => {
          if (listeningRequestedRef.current && connectedRef.current) {
            void startRecording({ force: true })
          }
        }, resumeDelayMs)
        return
      }
      updateStatus(micActiveRef.current ? 'recording' : 'ready')
    }
  }

  function connect() {
    reportPhoneDemoStatus('frontend-connecting')
    setError('')
    setEventLog([])
    setAssistantText('')
    setMetrics({ audioBytes: 0 })
    sessionUpdateSentRef.current = false
    connectedRef.current = false
    micActiveRef.current = false
    listeningRequestedRef.current = false
    openingLineStartedRef.current = false
    openingLineInProgressRef.current = false
    openingLineShouldListenAfterRef.current = false
    updateStatus('proxy-auth')
    startConnectionTimer()
    clientRef.current.connect(apiKey.trim(), model, endpoint, {
      onEvent: handleRealtimeEvent,
      onStatus(nextStatus) {
        if (nextStatus === 'disconnected') {
          updateStatus('idle')
        } else if (nextStatus === 'error') {
          updateStatus('error')
        } else {
          updateStatus(nextStatus as Status)
        }
      },
    })
  }

  function disconnect() {
    clearConnectionTimer()
    clearResponseTimer()
    sessionUpdateSentRef.current = false
    connectedRef.current = false
    micActiveRef.current = false
    listeningRequestedRef.current = false
    openingLineStartedRef.current = false
    openingLineInProgressRef.current = false
    openingLineShouldListenAfterRef.current = false
    void recorderRef.current.stop()
    playerRef.current.clear()
    clientRef.current.disconnect()
    updateStatus('idle')
  }

  async function endVoiceCall() {
    listeningRequestedRef.current = false
    autoCommitInProgressRef.current = false
    openingLineShouldListenAfterRef.current = false
    await recorderRef.current.stop()
    micActiveRef.current = false
    if (statusRef.current !== 'thinking') {
      updateStatus('ready')
    }
  }

  async function startRecording(options: { force?: boolean } = {}) {
    if (
      !canStartVoiceCapture({
        status: statusRef.current,
        connected: connectedRef.current,
        force: options.force,
      })
    ) {
      return
    }
    setError('')
    setAssistantText('')
    setMetrics({ audioBytes: 0 })
    playerRef.current.clear()
    audioChunkCountRef.current = 0
    autoCommitInProgressRef.current = false
    vadStateRef.current = { heardSpeech: false, lastSpeechAt: 0 }
    micActiveRef.current = true
    listeningRequestedRef.current = true
    clientRef.current.send({ type: 'input_audio_buffer.clear' })
    updateStatus('recording')
    try {
      await recorderRef.current.start(
        (base64Audio, rms) => {
          audioChunkCountRef.current += 1
          clientRef.current.send({ type: 'input_audio_buffer.append', audio: base64Audio })
          if (conversationModeRef.current === 'realtime' && !autoCommitInProgressRef.current) {
            const nextVadState = updateLocalVad(vadStateRef.current, {
              now: performance.now(),
              rms,
              threshold: 0.015,
              silenceMs: 900,
            })
            vadStateRef.current = {
              heardSpeech: nextVadState.heardSpeech,
              lastSpeechAt: nextVadState.lastSpeechAt,
            }
            if (nextVadState.shouldCommit && audioChunkCountRef.current > 8) {
              autoCommitInProgressRef.current = true
              void finishRealtimeTurn()
            }
          }
        },
        { inputDeviceId },
      )
      reportPhoneDemoStatus('listening-started')
    } catch (recordingError) {
      micActiveRef.current = false
      listeningRequestedRef.current = false
      updateStatus('ready')
      reportPhoneDemoStatus('listening-failed', formatMediaError(recordingError))
      setError(formatMediaError(recordingError))
    }
  }

  function startRealtimePhoneCall() {
    const request = buildManualCallOpeningLineRequest(autoDemoOptions.openingLine || undefined)
    startOpeningLine(request.openingLine, { listenAfterOpening: request.listenAfterOpening })
  }

  async function stopRecording() {
    if (status !== 'recording') {
      return
    }
    await recorderRef.current.stop()
    micActiveRef.current = false
    listeningRequestedRef.current = false
    if (conversationMode === 'realtime') {
      updateStatus('ready')
      return
    }

    if (audioChunkCountRef.current === 0) {
      updateStatus('ready')
      setError('没有收到麦克风音频。请确认浏览器允许麦克风权限，并且开始后至少说 1 秒再停止。')
      return
    }

    responseStartedAtRef.current = performance.now()
    startResponseTimer()
    updateStatus('thinking')
    commitAndRequestResponse()
  }

  async function finishRealtimeTurn() {
    await recorderRef.current.stop()
    micActiveRef.current = false
    if (audioChunkCountRef.current === 0) {
      autoCommitInProgressRef.current = false
      updateStatus('ready')
      return
    }

    responseStartedAtRef.current = performance.now()
    startResponseTimer()
    updateStatus('thinking')
    commitAndRequestResponse()
  }

  useEffect(() => {
    void refreshAudioDevices()
    if (!navigator.mediaDevices?.addEventListener) {
      return
    }

    const handleDeviceChange = () => {
      void refreshAudioDevices()
    }
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange)
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange)
    }
  }, [])

  useEffect(() => {
    if (!autoDemoOptions.enabled || !autoDemoOptions.autoConnect || autoConnectStartedRef.current) {
      return
    }
    autoConnectStartedRef.current = true
    window.setTimeout(connect, 300)
  }, [autoDemoOptions])

  useEffect(() => {
    if (!autoDemoOptions.enabled || !autoDemoOptions.waitForStartSignal) {
      return
    }
    const events = new EventSource('/api/phone-demo/events')
    events.addEventListener('opening', () => {
      const started = startOpeningLine(autoDemoOptions.openingLine, {
        listenAfterOpening: autoDemoOptions.autoListenAfterOpening,
        markAutoStarted: true,
      })
      reportPhoneDemoStatus(started ? 'opening-started' : 'opening-skipped')
    })
    events.onerror = () => {
      reportPhoneDemoStatus('control-stream-error')
    }
    return () => {
      events.close()
    }
  }, [autoDemoOptions])

  return (
    <main className="app-shell">
      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow"><Radio size={16} /> Step Audio 2 Voice Lab</p>
            <h1>实时语音对话测试台</h1>
          </div>
          <div className={`status-pill status-${status}`}>
            {status === 'proxy-auth' || status === 'connecting' || status === 'thinking' ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Activity size={16} />
            )}
            {statusText[status]}
          </div>
        </header>

        <section className="main-grid">
          <aside className="panel settings-panel">
            <div className="panel-heading">
              <Settings size={18} />
              <h2>连接</h2>
            </div>

            <label className="field">
              <span><KeyRound size={14} /> API Key</span>
              <input
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                type="password"
                placeholder="只保存在当前页面内存"
                autoComplete="off"
              />
            </label>

            <label className="field">
              <span>上游平台</span>
              <select value={endpoint} onChange={(event) => setEndpoint(event.target.value)}>
                {endpointOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>对话模式</span>
              <select value={conversationMode} onChange={(event) => setConversationMode(event.target.value as ConversationMode)}>
                <option value="realtime">本地 VAD 自动回复</option>
                <option value="push-to-talk">按键说话，松开发送</option>
              </select>
            </label>

            <label className="field">
              <span><Mic size={14} /> 输入设备</span>
              <select value={inputDeviceId} onChange={(event) => setInputDeviceId(event.target.value)} disabled={status === 'recording'}>
                {inputDevices.map((device, index) => (
                  <option key={`input-${device.deviceId || 'system'}-${index}`} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span><Volume2 size={14} /> 输出设备</span>
              <select value={outputDeviceId} onChange={(event) => void selectOutputDevice(event.target.value)}>
                {outputDevices.map((device, index) => (
                  <option key={`output-${device.deviceId || 'system'}-${index}`} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
            </label>

            <button className="ghost-button full-width-button" type="button" onClick={() => void refreshAudioDevicesWithPermission()}>
              <RefreshCw size={16} />
              刷新音频设备
            </button>

            {audioDeviceError ? <p className="device-note">{audioDeviceError}</p> : null}

            <label className="field">
              <span>模型</span>
              <select value={model} onChange={(event) => setModel(event.target.value)}>
                <option value="step-audio-2">step-audio-2</option>
                <option value="step-audio-2-mini">step-audio-2-mini</option>
                <option value="step-1o-audio">step-1o-audio</option>
              </select>
            </label>

            <label className="field">
              <span>音色</span>
              <select value={voice} onChange={(event) => setVoice(event.target.value)}>
                <option value="qingchunshaonv">qingchunshaonv</option>
                <option value="wenrounansheng">wenrounansheng</option>
                <option value="elegantgentle-female">elegantgentle-female</option>
                <option value="livelybreezy-female">livelybreezy-female</option>
              </select>
            </label>

            <label className="field">
              <span>系统提示</span>
              <textarea value={instructions} onChange={(event) => setInstructions(event.target.value)} rows={5} />
            </label>

            <div className="button-row">
              <button className="primary-button" disabled={!canConnect} onClick={connect}>
                <Cable size={18} />
                连接
              </button>
              <button className="ghost-button" disabled={!isConnected} onClick={disconnect}>
                <Unplug size={18} />
                断开
              </button>
            </div>

            <p className="privacy-note"><Shield size={15} /> Key 通过本地代理转发，不写入文件或浏览器存储。</p>
          </aside>

          <section className="panel stage-panel">
            <div className="meter-strip">
              {metricRows.map(([label, value, unit]) => (
                <div className="metric" key={label}>
                  <span>{label}</span>
                  <strong>{typeof value === 'number' ? `${value} ${unit}` : '-'}</strong>
                </div>
              ))}
            </div>

            <div className="voice-stage">
              <button
                className={`mic-button ${status === 'recording' ? 'is-recording' : ''}`}
                disabled={micButtonDisabled}
                onClick={
                  conversationMode === 'realtime'
                    ? phoneModeActive
                      ? endVoiceCall
                      : startRealtimePhoneCall
                    : status === 'recording'
                      ? stopRecording
                      : () => startRecording()
                }
                aria-label={micButtonLabel}
              >
                {phoneModeActive || status === 'recording' ? <Square size={42} /> : <Mic size={48} />}
              </button>
              <div>
                <p className="stage-title">{micButtonTitle}</p>
                <p className="stage-copy">
                {phoneModeActive
                    ? status === 'thinking'
                      ? '模型正在回复，回复结束后会自动继续监听。再次点击可结束连续通话。'
                      : '正在持续监听。你停顿后模型会自动回复，回复完会继续等你说下一句。'
                    : status === 'recording'
                    ? conversationMode === 'realtime'
                      ? '实时模式会持续发送麦克风音频，停顿后模型会自动回复。'
                      : '说完后再次点击，页面会提交音频并播放模型回复。'
                    : conversationMode === 'realtime'
                      ? '连接成功后，点一次开始像打电话一样连续交流。'
                      : '连接成功后，用麦克风和模型直接语音对话。'}
                </p>
              </div>
            </div>

            <div className="assistant-output">
              <div className="output-heading">
                <Volume2 size={18} />
                <h2>模型回复</h2>
                <button className="icon-button" onClick={() => playerRef.current.clear()} title="停止当前播放">
                  <Trash2 size={16} />
                </button>
              </div>
              <p>{assistantText || '模型的文字/语音转写会显示在这里。'}</p>
            </div>

            {error ? <div className="error-box">{error}</div> : null}
          </section>

          <aside className="panel events-panel">
            <div className="panel-heading">
              <Gauge size={18} />
              <h2>事件流</h2>
            </div>
            <div className="event-list">
              {eventLog.length ? (
                eventLog.map((entry, index) => (
                  <div className="event-row" key={buildEventLogKey(entry, index)}>
                    <Waves size={14} />
                    <span>{entry.type}</span>
                    <time>{entry.at}</time>
                  </div>
                ))
              ) : (
                <p className="empty-log">连接后会看到 Realtime API 事件。</p>
              )}
            </div>
          </aside>
        </section>
      </section>
    </main>
  )
}
