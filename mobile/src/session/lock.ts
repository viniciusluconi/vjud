import * as LocalAuthentication from 'expo-local-authentication'
import { AppState, Keyboard } from 'react-native'
import { create } from 'zustand'

import { t } from '@/i18n'
import { useSession } from './store'

// With the lock on, the Keychain asks for Face ID when the app opens. Here is the other half: asking again when
// the app comes back after some time in the background.

const GRACE_MS = 60_000

export const useLock = create<{ locked: boolean }>(() => ({ locked: false }))

/** lockKind is what this phone can ask for: "Face ID", "Touch ID", or null when nothing is set up. */
export async function lockKind(): Promise<string | null> {
  if (!(await LocalAuthentication.isEnrolledAsync())) return null
  const kinds = await LocalAuthentication.supportedAuthenticationTypesAsync()
  return kinds.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
    ? 'Face ID'
    : 'Touch ID'
}

/** askIdentity shows Face ID, or the phone's passcode when it fails. */
export async function askIdentity() {
  const { success } = await LocalAuthentication.authenticateAsync({
    promptMessage: t('app.lock.prompt'),
    cancelLabel: t('globals.messages.cancel')
  })
  return success
}

export async function unlock() {
  if (await askIdentity()) useLock.setState({ locked: false })
}

/**
 * watchLock covers the app as it leaves, so nothing shows when it comes back. A short absence uncovers it; after a
 * longer one it asks for Face ID.
 */
export function watchLock() {
  let leftAt = 0
  const subscription = AppState.addEventListener('change', (state) => {
    if (state === 'background' && useSession.getState().lockEnabled) {
      // One that was already locked stays so until someone unlocks it.
      if (!useLock.getState().locked) leftAt = Date.now()
      // A field in use would bring the keyboard back over the lock.
      Keyboard.dismiss()
      useLock.setState({ locked: true })
    } else if (state === 'active' && leftAt) {
      const away = Date.now() - leftAt
      leftAt = 0
      // Less than nothing is a clock set back, which says nothing about the time away.
      if (away < 0 || away > GRACE_MS) void unlock()
      else useLock.setState({ locked: false })
    }
  })
  return () => {
    subscription.remove()
    useLock.setState({ locked: false })
  }
}
