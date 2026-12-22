/** The address a build may bring filled in. Empty: the person writes it on the sign-in screen. */
export const DEFAULT_SERVER = process.env.EXPO_PUBLIC_SERVIDOR ?? ''

/**
 * Only the builds made for tests talk to a server on the same machine without https. The TestFlight and
 * App Store builds never set it.
 */
export const IS_TEST_BUILD = process.env.EXPO_PUBLIC_TESTE === '1'

const LOCAL = /^http:\/\/localhost(:\d+)?$/

/**
 * normalizeServer turns what was typed ("vjud.exemplo.com/") into the server's address
 * ("https://vjud.exemplo.com"). Null when it is not an address, or when it is not https.
 */
export function normalizeServer(text: string): string | null {
  const typed = text.trim().replace(/\/+$/, '')
  if (!typed || /\s/.test(typed)) return null
  if (IS_TEST_BUILD && LOCAL.test(typed)) return typed
  const address = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`
  const match = /^https:\/\/([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(:\d{1,5})?(?:[/?#].*)?$/i.exec(
    address
  )
  if (!match || !match[1]!.includes('.')) return null
  return `https://${match[1]!.toLowerCase()}${match[2] ?? ''}`
}
