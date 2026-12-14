import { describe, expect, it } from 'vitest'
import { dueDateIn, mondayOf, routineStatus, routineStreak } from '@/lib/routines'

const friday = { id: 'r', weekday: 5 }
// 14 Dec 2026 is a Monday; 18 Dec is the Friday.
describe('weekly routines', () => {
  it('finds the week and the due day', () => {
    expect(mondayOf('2026-12-20')).toBe('2026-12-14') // Sunday belongs to the week before
    expect(dueDateIn(friday, '2026-12-14')).toBe('2026-12-18')
    expect(dueDateIn({ weekday: 0 }, '2026-12-14')).toBe('2026-12-20')
  })
  it('is upcoming, due, then overdue until done', () => {
    expect(routineStatus(friday, [], '2026-12-16')).toBe('upcoming')
    expect(routineStatus(friday, [], '2026-12-18')).toBe('today')
    expect(routineStatus(friday, [], '2026-12-19')).toBe('overdue')
    expect(routineStatus(friday, [{ routine_id: 'r', week: '2026-12-14' }], '2026-12-19')).toBe('done')
  })
  it('counts weeks in a row', () => {
    const logs = ['2026-11-30', '2026-12-07'].map((week) => ({ routine_id: 'r', week }))
    expect(routineStreak(friday, logs, '2026-12-16')).toBe(2) // this week not done yet: still 2
    expect(routineStreak(friday, [...logs, { routine_id: 'r', week: '2026-12-14' }], '2026-12-18')).toBe(3)
    expect(routineStreak(friday, [{ routine_id: 'r', week: '2026-11-23' }], '2026-12-16')).toBe(0)
  })
})
