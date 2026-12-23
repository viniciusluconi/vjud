import { useEffect, useState } from 'react'

const WAIT_MS = 250

/** useDebounced gives a value once it has stopped changing for a moment, such as a search being typed. */
export function useDebounced<T>(value: T, wait = WAIT_MS): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), wait)
    return () => clearTimeout(timer)
  }, [value, wait])
  return settled
}
