import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

import { onSignOut } from '@/session'

// The conversations opened last, which the search offers before anything is typed. Only their ids stay on the phone,
// and nothing of them for the next person: the end of the session deletes what is kept.

const KEY = 'vjud.conversas.recentes'
const MAX = 10

export const useRecents = create<{ uuids: string[] }>(() => ({ uuids: [] }))

function keep(uuids: string[]) {
  useRecents.setState({ uuids })
  const saved = uuids.length
    ? AsyncStorage.setItem(KEY, JSON.stringify(uuids))
    : AsyncStorage.removeItem(KEY)
  void saved.catch(() => undefined)
}

const others = (uuid: string) => useRecents.getState().uuids.filter((other) => other !== uuid)

/** rememberOpened puts a conversation before the others. */
export function rememberOpened(uuid: string) {
  if (useRecents.getState().uuids[0] !== uuid) keep([uuid, ...others(uuid)].slice(0, MAX))
}

/** forgetOpened takes out one that was deleted, or that the person may no longer read. */
export function forgetOpened(uuid: string) {
  if (useRecents.getState().uuids.includes(uuid)) keep(others(uuid))
}

export const clearRecents = () => keep([])

/** restoreRecents reads the ones of the last time, after what was already opened now. */
export async function restoreRecents() {
  try {
    const saved: string[] = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]')
    if (saved.length) keep([...new Set([...useRecents.getState().uuids, ...saved])].slice(0, MAX))
  } catch {
    // What cannot be read is not missed.
  }
}

onSignOut(() => useRecents.setState({ uuids: [] }))
