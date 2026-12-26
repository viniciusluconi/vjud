import { describe, expect, test, vi } from 'vitest'
import { useBusinessHours } from './useBusinessHours.js'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))

const { isWithinBusinessHours, getNextWorkingTime } = useBusinessHours()
// 2026-12-22 is a Tuesday. The office is 3 hours behind UTC.
const at = (day, time) => new Date(`2026-12-${day}T${time}:00-03:00`)
const open = (hours, day, time) => isWithinBusinessHours(hours, at(day, time), -180)
const next = (hours, day, time) => getNextWorkingTime(hours, at(day, time), -180)?.getTime()

describe('the hours of the office', () => {
  const office = {
    hours: { Tuesday: { open: '09:00', close: '18:00' }, Wednesday: { open: '09:00', close: '18:00' } },
    holidays: [{ name: 'Holiday', date: '2026-12-23' }]
  }

  test('during the day', () => {
    expect(['08:59', '09:00', '18:00', '18:01'].map((time) => open(office, 22, time))).toEqual([false, true, true, false])
    expect(open(office, 23, '10:00'), 'a holiday').toBe(false)
    expect(open(office, 24, '10:00'), 'a day it does not open').toBe(false)
    expect(next(office, 22, '07:00')).toBe(at(22, '09:00').getTime())
    expect(next(office, 22, '19:00'), 'the holiday is skipped').toBe(at(29, '09:00').getTime())
  })

  test('through the night', () => {
    const night = { hours: { Tuesday: { open: '22:00', close: '06:00' } } }
    expect(open(night, 22, '21:59')).toBe(false)
    expect(open(night, 22, '23:30')).toBe(true)
    expect(open(night, 23, '05:30'), 'the rest of it, the next day').toBe(true)
    expect(open(night, 23, '06:30')).toBe(false)
    expect(open(night, 23, '23:30'), 'a day it does not open').toBe(false)
    expect(next(night, 22, '12:00')).toBe(at(22, '22:00').getTime())
    expect(next(night, 23, '12:00')).toBe(at(29, '22:00').getTime())
  })

  test('without hours at all', () => {
    expect(open({ is_always_open: true }, 24, '03:00')).toBe(true)
    expect(open({}, 22, '10:00')).toBe(false)
    expect(next({}, 22, '10:00')).toBeUndefined()
  })
})
