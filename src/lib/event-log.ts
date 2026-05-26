export type EventLogKeyEntry = {
  id: number
  at: string
  type: string
}

export function buildEventLogKey(entry: EventLogKeyEntry, index: number) {
  return `${entry.id}-${index}-${entry.at}-${entry.type}`
}
