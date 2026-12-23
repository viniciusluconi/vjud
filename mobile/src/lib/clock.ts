import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { officeClock } from '@web/viajud/dates'

// What is written from the current time is drawn again when it changes. Otherwise, in an app that stays open, a
// deadline that was "amanhã" would still say so on the day it is due.

const MINUTE = 60_000
const QUARTER = 15 * MINUTE

const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
let stop = () => {}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    const timer = setInterval(tell, MINUTE)
    // iOS stops the timers of an app that is out of sight.
    const app = AppState.addEventListener('change', tell)
    stop = () => {
      clearInterval(timer)
      app.remove()
    }
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) stop()
  }
}

/** clock makes a hook that gives the time. It is another one when `sign` changes, looked at once in each `period`. */
function clock(period: number, sign: (date: Date) => string | number) {
  let now = new Date()
  let known = sign(now)
  let looked = Math.floor(now.getTime() / period)
  const read = () => {
    const date = new Date()
    const slot = Math.floor(date.getTime() / period)
    if (slot === looked) return now
    looked = slot
    const next = sign(date)
    if (next !== known) {
      known = next
      now = date
    }
    return now
  }
  return () => useSyncExternalStore(subscribe, read)
}

/** useToday gives a moment of the current day, and draws again when the day changes, the phone's or the office's. */
export const useToday = clock(
  // In every time zone the day begins at a quarter of an hour.
  QUARTER,
  (date) => `${date.toDateString()} ${officeClock(date).day}`
)

/** useMinute gives the current time, and draws again at each minute. */
export const useMinute = clock(MINUTE, (date) => date.getTime())
