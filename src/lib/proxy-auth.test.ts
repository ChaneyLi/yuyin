import { describe, expect, test } from 'vitest'
import { resolveProxyApiKey } from './proxy-auth'

describe('resolveProxyApiKey', () => {
  test('uses explicit client key by default', () => {
    expect(resolveProxyApiKey({ clientApiKey: 'client-key', envApiKey: 'env-key' })).toBe('client-key')
  })

  test('uses environment key only for local auto demo sentinel', () => {
    expect(resolveProxyApiKey({ clientApiKey: '__USE_ENV_STEPFUN_API_KEY__', envApiKey: 'env-key' })).toBe('env-key')
  })

  test('rejects local auto demo sentinel when env key is absent', () => {
    expect(() => resolveProxyApiKey({ clientApiKey: '__USE_ENV_STEPFUN_API_KEY__' })).toThrow(
      'STEPFUN_API_KEY is not set',
    )
  })
})
