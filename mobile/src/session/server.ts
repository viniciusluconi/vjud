import AsyncStorage from '@react-native-async-storage/async-storage'

import { DEFAULT_SERVER, normalizeServer } from '@/config'

const KEY = 'vjud.servidor'

/** lastServer is where the person signed in the last time, or the address the build brought. */
export async function lastServer(): Promise<string> {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null)
  return normalizeServer(saved ?? DEFAULT_SERVER) ?? ''
}

export const rememberServer = (server: string) => AsyncStorage.setItem(KEY, server)
export const forgetServer = () => AsyncStorage.removeItem(KEY)

/** serverName is the address without what is the same for all: "vjud.exemplo.com". */
export const serverName = (server: string) => server.replace(/^https?:\/\//, '')
