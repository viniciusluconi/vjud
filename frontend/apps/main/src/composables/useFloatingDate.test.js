// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, ref } from 'vue'
import { useFloatingDate } from './useFloatingDate'

const ROW_PX = 100
let app
let view
let date

// Two days of messages, each 100px tall.
const DAYS = ['2026-12-24T10:00:00Z', '2026-12-24T11:00:00Z', '2026-12-25T09:00:00Z', '2026-12-25T10:00:00Z']

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] })
  const content = document.createElement('div')
  DAYS.forEach((createdAt, index) => {
    const row = document.createElement('div')
    row.dataset.createdAt = createdAt
    if (index % 2 === 0) row.dataset.dayStart = 'true'
    Object.defineProperties(row, { offsetTop: { value: index * ROW_PX }, offsetHeight: { value: ROW_PX } })
    content.append(row)
  })
  view = { scrollTop: 0 }
  app = createApp({
    setup () {
      date = useFloatingDate(ref(view), ref(content))
      return () => null
    }
  })
  app.mount(document.createElement('div'))
})
afterEach(() => {
  app.unmount()
  vi.useRealTimers()
})

const scrollTo = (top) => {
  view.scrollTop = top
  date.showFloatingDate()
  vi.advanceTimersByTime(20)
  return date.floatingDate.value
}

it('shows the day of the message at the top, and fades after the scrolling stops', () => {
  expect(scrollTo(150)).toBe(DAYS[1])
  vi.advanceTimersByTime(1000)
  expect(scrollTo(320)).toBe(DAYS[3])
  vi.advanceTimersByTime(1000)
  expect(date.floatingDate.value).toBe(DAYS[3])
  vi.advanceTimersByTime(600)
  expect(date.floatingDate.value).toBe('')
})

it('goes away at once when another conversation takes the place', () => {
  expect(scrollTo(150)).toBe(DAYS[1])
  date.hideFloatingDate()
  expect(date.floatingDate.value).toBe('')
})

it("gives way to the day's own chip while that one is in view", () => {
  expect(scrollTo(0)).toBe('')
  expect(scrollTo(210)).toBe('')
  expect(scrollTo(230)).toBe(DAYS[2])
})
