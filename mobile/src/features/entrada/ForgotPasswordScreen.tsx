import { router } from 'expo-router'
import { useEffect, useState } from 'react'

import { readEnvelope, send } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { t } from '@/i18n'
import { isEmail } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { lastServer } from '@/session/server'
import { Button } from '@/ui/Button'
import { Group } from '@/ui/rows'
import { toast } from '@/ui/toast'
import { EntryField } from './EntryField'
import { Frame } from './Frame'

/** ForgotPasswordScreen asks for the link that sets a new password. The link opens in the browser. */
export function ForgotPasswordScreen() {
  const [server, setServer] = useState('')
  const [email, setEmail] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState('')
  const [attempts, setAttempts] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void lastServer().then(setServer)
  }, [])

  const submit = async () => {
    const address = email.trim()
    if (!isEmail(address)) {
      setInvalid(true)
      setError(t('validation.invalidEmail'))
      setAttempts((count) => count + 1)
      return
    }
    setBusy(true)
    setError('')
    try {
      readEnvelope(
        await send({ server, headers: {} }, 'POST', '/api/v1/agents/reset-password', {
          body: { email: address }
        })
      )
      toast.success(t('auth.checkEmailForReset'))
      if (router.canGoBack()) router.back()
      else router.replace(routes.signIn())
    } catch (problem) {
      setError(errorMessage(problem))
      setAttempts((count) => count + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Frame
      leaves
      title={t('auth.resetPassword')}
      subtitle={t('auth.enterEmailForReset')}
      error={error}
      attempts={attempts}
      action={
        <Button
          block
          size="lg"
          label={t('auth.sendResetLink')}
          busyLabel={t('globals.messages.sending')}
          loading={busy}
          disabled={!server}
          onPress={() => void submit()}
        />
      }
    >
      <Group>
        <EntryField
          label={t('globals.terms.email')}
          value={email}
          onChangeText={(text) => {
            setEmail(text)
            if (invalid && isEmail(text.trim())) {
              setInvalid(false)
              setError('')
            }
          }}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          returnKeyType="send"
          onSubmitEditing={() => void submit()}
          wrong={invalid}
        />
      </Group>
    </Frame>
  )
}
