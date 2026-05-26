export type RealtimeEndpoint = {
  id: string
  label: string
  url: string
}

export const endpointOptions: RealtimeEndpoint[] = [
  {
    id: 'cn',
    label: '中文开放平台 api.stepfun.com',
    url: 'wss://api.stepfun.com/v1/realtime',
  },
  {
    id: 'global',
    label: '国际平台 api.stepfun.ai',
    url: 'wss://api.stepfun.ai/v1/realtime',
  },
  {
    id: 'step-plan',
    label: 'Step Plan api.stepfun.com/step_plan',
    url: 'wss://api.stepfun.com/step_plan/v1/realtime',
  },
]

export function resolveRealtimeEndpoint(id: string | null | undefined) {
  return endpointOptions.find((endpoint) => endpoint.id === id) ?? endpointOptions[0]
}
