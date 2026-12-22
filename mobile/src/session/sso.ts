import * as Crypto from 'expo-crypto'
import * as WebBrowser from 'expo-web-browser'

import { readEnvelope, send } from '@/api/client'
import { ApiError } from '@/api/errors'
import type { AppInfo } from '@/api/types/account'
import { t, type TextKey } from '@/i18n'
import { deviceDescription } from './device'
import { openAppSession, type AppLogin } from './index'

// Signing in through the office's identity provider. It happens in the iPhone's own sign-in window, which the
// app cannot read; what comes back is a code that only this phone can exchange, once and within two minutes.

const RETURN = 'vjud://entrar'

const ERRORS: Record<string, TextKey> = {
  oidc_invalid_client: 'auth.oidcInvalidClient',
  oidc_access_denied: 'auth.oidcAccessDenied',
  oidc_session_expired: 'auth.oidcSessionExpired',
  oidc_no_account: 'auth.oidcNoAccount',
  oidc_account_disabled: 'user.accountDisabled',
  oidc_email_not_verified: 'auth.oidcEmailNotVerified'
}

const toBase64Url = (base64: string) =>
  base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const randomText = () =>
  Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join('')

export function readReturn(url: string) {
  const query = url.split('?')[1]?.split('#')[0] ?? ''
  return Object.fromEntries(
    query
      .split('&')
      .filter(Boolean)
      .map((pair) => pair.split('=').map(decodeURIComponent) as [string, string])
  )
}

/** signInWithProvider opens the provider's page. False when the person closes it. */
export async function signInWithProvider(server: string, appInfo: AppInfo, provider: number) {
  const verifier = randomText()
  const state = randomText()
  const challenge = toBase64Url(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64
    })
  )
  const next = `/api/v1/app/oidc/authorize?challenge=${challenge}&state=${state}`
  const result = await WebBrowser.openAuthSessionAsync(
    `${server}/api/v1/oidc/${provider}/login?next=${encodeURIComponent(next)}`,
    RETURN,
    // Without the browser's cookies: the web session it needs does not stay on the phone.
    { preferEphemeralSession: true }
  )
  if (result.type !== 'success') return false

  const answer = readReturn(result.url)
  if (answer.error) {
    throw new ApiError('unauthorized', t(ERRORS[answer.error] ?? 'auth.oidcLoginFailed'))
  }
  // An answer to someone else's request is refused.
  if (!answer.code || answer.state !== state) {
    throw new ApiError('unauthorized', t('auth.oidcLoginFailed'))
  }
  const exchanged = await send({ server, headers: {} }, 'POST', '/api/v1/app/oidc/exchange', {
    body: { code: answer.code, verifier, ...deviceDescription() }
  })
  await openAppSession(server, appInfo, readEnvelope<AppLogin>(exchanged))
  return true
}
