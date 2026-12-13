import { describe, expect, it } from 'vitest'
import { formatVisitDay, todayInTokyo } from './date'

describe('todayInTokyo', () => {
  it('UTC 15:00 より前は UTC と同じ日付', () => {
    expect(todayInTokyo(new Date('2026-12-12T14:59:59Z'))).toBe('2026-12-12')
  })

  it('UTC 15:00 以降は日本時間では翌日', () => {
    expect(todayInTokyo(new Date('2026-12-12T15:00:00Z'))).toBe('2026-12-13')
  })
})

describe('formatVisitDay', () => {
  it('YYYY.MM.DD にする', () => {
    expect(formatVisitDay('2026-09-20')).toBe('2026.09.20')
  })
})
