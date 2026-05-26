export const envStepfunApiKeySentinel = '__USE_ENV_STEPFUN_API_KEY__'

type ResolveProxyApiKeyOptions = {
  clientApiKey?: string
  envApiKey?: string
}

export function resolveProxyApiKey({ clientApiKey, envApiKey }: ResolveProxyApiKeyOptions) {
  if (clientApiKey === envStepfunApiKeySentinel) {
    if (!envApiKey) {
      throw new Error('STEPFUN_API_KEY is not set')
    }
    return envApiKey
  }

  return clientApiKey
}
