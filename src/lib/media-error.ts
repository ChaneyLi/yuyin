export function formatMediaError(error: unknown) {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return '麦克风权限被拒绝。请在浏览器地址栏允许此页面使用麦克风；如果当前 in-app browser 不弹权限，请用 Chrome 打开 http://127.0.0.1:5174/ 再试。'
  }

  if (error instanceof Error && /permission denied/i.test(error.message)) {
    return '麦克风权限被拒绝。请在浏览器地址栏允许此页面使用麦克风；如果当前 in-app browser 不弹权限，请用 Chrome 打开 http://127.0.0.1:5174/ 再试。'
  }

  if (error instanceof DOMException && error.name === 'NotFoundError') {
    return '没有找到可用麦克风。请确认系统已连接麦克风，并允许浏览器访问。'
  }

  if (error instanceof Error) {
    return `无法启动麦克风：${error.message}`
  }

  return '无法启动麦克风。请检查浏览器麦克风权限。'
}
