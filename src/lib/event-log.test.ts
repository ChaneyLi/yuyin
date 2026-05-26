import { describe, expect, test } from 'vitest'
import { buildEventLogKey } from './event-log'

describe('buildEventLogKey', () => {
  test('stays unique when hot reload preserves old entries with reused ids', () => {
    const entry = { id: 147, at: '6:35:52 PM', type: 'conversation.item.created' }

    expect(buildEventLogKey(entry, 0)).not.toBe(buildEventLogKey(entry, 1))
  })
})
