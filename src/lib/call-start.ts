import { defaultPhoneOpeningLine } from './auto-demo'

export type ManualCallOpeningLineRequest = {
  openingLine: string
  listenAfterOpening: boolean
}

export function buildManualCallOpeningLineRequest(openingLine = defaultPhoneOpeningLine): ManualCallOpeningLineRequest {
  return {
    openingLine,
    listenAfterOpening: true,
  }
}
