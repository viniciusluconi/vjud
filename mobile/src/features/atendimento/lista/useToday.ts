import { isSameDay, startOfDay } from 'date-fns'
import { useEffect, useState } from 'react'

const MINUTE = 60_000

/** useToday gives the current day, and draws again at midnight what is written from it. */
export function useToday() {
  const [today, setToday] = useState(() => startOfDay(new Date()))
  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date()
      setToday((before) => (isSameDay(before, now) ? before : startOfDay(now)))
    }, MINUTE)
    return () => clearInterval(timer)
  }, [])
  return today
}
