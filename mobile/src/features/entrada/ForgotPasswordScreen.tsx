import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet } from 'react-native'

import { readEnvelope, send } from '@/api/client'
import { errorMessage } from '@/api/errors'
import { t } from '@/i18n'
import { isEmail } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { lastServer } from '@/session/server'
import { Button } from '@/ui/Button'
import { Field, Input } from '@/ui/Input'
import { toast } from '@/ui/toast'
import { Frame, FrameLink } from './Frame'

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

  const back = () => (router.canGoBack() ? router.back() : router.replace(routes.signIn()))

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
      back()
    } catch (problem) {
      setError(errorMessage(problem))
      setAttempts((count) => count + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Frame
      title={t('auth.resetPassword')}
      subtitle={t('auth.enterEmailForReset')}
      error={error}
      attempts={attempts}
      after={<FrameLink label={t('auth.backToLogin')} onPress={back} style={styles.back} />}
    >
      <Field muted label={t('globals.terms.email')}>
        <Input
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
          invalid={invalid}
        />
      </Field>
      <Button
        block
        label={t('auth.sendResetLink')}
        busyLabel={t('globals.messages.sending')}
        loading={busy}
        disabled={!server}
        onPress={() => void submit()}
      />
    </Frame>
  )
}

const styles = StyleSheet.create({ back: { alignSelf: 'center' } })
