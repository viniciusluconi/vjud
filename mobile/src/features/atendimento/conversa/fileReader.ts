import { useEffect, useState } from 'react'

import { useNetwork } from '@/realtime/network'
import { onSignOut } from '@/session'
import { fileKey, type FileLike } from './attachments'

/**
 * fileReader reads something of the files of a conversation, once each, so that one which comes back to the screen
 * has it from the start. One that failed is read again the next time.
 */
export function fileReader<T>(read: (file: FileLike) => Promise<T>, kept = Infinity) {
  const known = new Map<string, Promise<T>>()
  onSignOut(() => known.clear())

  const put = (file: FileLike, reading: Promise<T>) => {
    const key = fileKey(file)
    known.set(key, reading)
    reading.catch(() => known.delete(key))
    if (known.size > kept) known.delete(known.keys().next().value!)
    return reading
  }
  const of = (file: FileLike) => known.get(fileKey(file)) ?? put(file, read(file))

  /** Undefined until it is read, and null when it could not be. */
  function useRead(file: FileLike, wanted = true) {
    const [found, setFound] = useState<T | null>()
    const key = fileKey(file)
    // What could not be read without a network is read again with one.
    const online = useNetwork((state) => state.online)
    useEffect(() => {
      if (!wanted) return
      let current = true
      const show = (value: T | null) => {
        if (current) setFound(value)
      }
      of(file).then(show, () => show(null))
      return () => {
        current = false
      }
      // The file is the same while its key is.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, wanted, online])
    return found
  }

  return { of, put, useRead }
}
