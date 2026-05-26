const unsendableCloseCodes = new Set([1004, 1005, 1006, 1015])

export function normalizeCloseCode(code: number) {
  if (code >= 1000 && code <= 4999 && !unsendableCloseCodes.has(code)) {
    return code
  }
  return 1000
}
