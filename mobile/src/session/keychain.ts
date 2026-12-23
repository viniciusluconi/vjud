import * as SecureStore from 'expo-secure-store'

import { t } from '@/i18n'

const optionsFor = (locked: boolean): SecureStore.SecureStoreOptions => ({
  // It never leaves this phone, not even in a backup, and only opens while the phone is unlocked.
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  // With the lock on, the Keychain itself asks for Face ID before giving the value back.
  ...(locked ? { requireAuthentication: true, authenticationPrompt: t('app.lock.prompt') } : {})
})

export const read = (key: string, locked: boolean) =>
  SecureStore.getItemAsync(key, optionsFor(locked))

export const write = (key: string, value: string, locked: boolean) =>
  SecureStore.setItemAsync(key, value, optionsFor(locked))

export const remove = (key: string) => SecureStore.deleteItemAsync(key)
