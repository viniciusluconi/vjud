import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'

import { t } from '@/i18n'

/** How this phone proves who it is. The password is never kept: only what the server gave in exchange. */
export type Credential = { server: string; userId: number; email: string } & (
  | { kind: 'app'; token: string; expiresAt: string }
  // A server without the app's own session: the web's cookies, valid for some hours.
  | { kind: 'web'; session: string; csrf: string }
)

const KEY = 'vjud.sessao'
const LOCK_KEY = 'vjud.faceid'
const INSTALLED_KEY = 'vjud.instalado'

// It never leaves this phone, not even in a backup, and only opens while the phone is unlocked.
const accessible = SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY

const optionsFor = (locked: boolean): SecureStore.SecureStoreOptions => ({
  keychainAccessible: accessible,
  // With the lock on, the Keychain itself asks for Face ID before giving the credential back.
  ...(locked ? { requireAuthentication: true, authenticationPrompt: t('app.lock.prompt') } : {})
})

export const isLockEnabled = async () => (await AsyncStorage.getItem(LOCK_KEY)) === '1'

/** readCredential gives the saved credential, or null. It rejects when Face ID is refused. */
export async function readCredential(): Promise<Credential | null> {
  // The Keychain outlives the app: what a removed installation left behind is not this one's session.
  if (!(await AsyncStorage.getItem(INSTALLED_KEY))) {
    await deleteCredential()
    await AsyncStorage.setItem(INSTALLED_KEY, '1')
    return null
  }
  const saved = await SecureStore.getItemAsync(KEY, optionsFor(await isLockEnabled()))
  if (!saved) return null
  try {
    return JSON.parse(saved) as Credential
  } catch {
    return null
  }
}

export async function saveCredential(credential: Credential, locked: boolean) {
  // An item keeps the protection it was created with, so changing it means writing it again.
  await SecureStore.deleteItemAsync(KEY)
  await SecureStore.setItemAsync(KEY, JSON.stringify(credential), optionsFor(locked))
  if (locked) await AsyncStorage.setItem(LOCK_KEY, '1')
  else await AsyncStorage.removeItem(LOCK_KEY)
  await AsyncStorage.setItem(INSTALLED_KEY, '1')
}

export async function deleteCredential() {
  await SecureStore.deleteItemAsync(KEY)
  await AsyncStorage.removeItem(LOCK_KEY)
}

/** connectionOf gives the headers that carry the credential in a request. */
export function connectionOf(credential: Credential) {
  const headers: Record<string, string> =
    credential.kind === 'app'
      ? { Authorization: `Bearer ${credential.token}` }
      : {
          Cookie: `libredesk_session=${credential.session}; csrf_token=${credential.csrf}`,
          'X-CSRFTOKEN': credential.csrf
        }
  return { server: credential.server, headers }
}

/** readCookie takes one cookie out of a Set-Cookie header, which iOS joins into a single line. */
export function readCookie(header: string | null, name: string): string {
  const match = new RegExp(`(?:^|[,;]\\s*)${name}=([^;,]*)`).exec(header ?? '')
  return match ? match[1]! : ''
}
