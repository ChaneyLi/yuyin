export type AutoDemoOptions = {
  enabled: boolean
  autoConnect: boolean
  autoListenAfterOpening: boolean
  waitForStartSignal: boolean
  openingLine: string
}

export const defaultPhoneOpeningLine = '你好，我是一个 AI 语音助手，现在在做电话语音测试。请问你现在方便简单聊两句吗？'

export function parseAutoDemoOptions(params: URLSearchParams): AutoDemoOptions {
  const enabled = params.get('demo') === 'phone-auto'
  if (!enabled) {
    return {
      enabled: false,
      autoConnect: false,
      autoListenAfterOpening: false,
      waitForStartSignal: false,
      openingLine: '',
    }
  }

  return {
    enabled: true,
    autoConnect: params.get('autoConnect') === '1',
    autoListenAfterOpening: params.get('autoListen') === '1',
    waitForStartSignal: params.get('startPaused') === '1',
    openingLine: params.get('opening') || defaultPhoneOpeningLine,
  }
}
