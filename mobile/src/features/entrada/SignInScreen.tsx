import { useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import { errorMessage } from '@/api/errors'
import type { AppInfo, PublicConfig, SsoProvider } from '@/api/types/account'
import { normalizeServer } from '@/config'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { getAppInfo, getPublicConfig, signIn } from '@/session'
import { forgetServer, lastServer, rememberServer, serverName } from '@/session/server'
import { signInWithProvider } from '@/session/sso'
import { useSession } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { Field, Input, PasswordInput, type InputHandle } from '@/ui/Input'
import { Loading } from '@/ui/Spinner'
import { ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { Frame } from './Frame'

/** The built-in administrator signs in by this name instead of an e-mail. */
const BUILT_IN = 'System'
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const isEmail = (text: string) => EMAIL.test(text)

/** SignInScreen asks where the office's Vjud is, once, and then who the person is. */
export function SignInScreen() {
  // Undefined while the last address is being read, and empty when there is none.
  const [server, setServer] = useState<string>()

  useEffect(() => {
    void lastServer().then(setServer)
  }, [])

  if (server === undefined) return null
  if (!server) return <ServerForm onChosen={setServer} />
  return (
    <Credentials
      server={server}
      onChangeServer={() => {
        void forgetServer()
        setServer('')
      }}
    />
  )
}

function ServerForm({ onChosen }: { onChosen: (server: string) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [attempts, setAttempts] = useState(0)
  const [busy, setBusy] = useState(false)

  const fail = (message: string) => {
    setError(message)
    setAttempts((count) => count + 1)
  }

  const submit = async () => {
    const server = normalizeServer(text)
    if (!server) return fail(t('app.signIn.serverInvalid'))
    setBusy(true)
    setError('')
    try {
      await getPublicConfig(server)
      await rememberServer(server)
      onChosen(server)
    } catch (problem) {
      fail(errorMessage(problem))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Frame title="Vjud" subtitle={t('auth.signIn')} error={error} attempts={attempts}>
      <Field label={t('app.signIn.server')} hint={t('app.signIn.serverHint')}>
        <Input
          value={text}
          onChangeText={setText}
          placeholder={t('app.signIn.serverPlaceholder')}
          keyboardType="url"
          textContentType="URL"
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          invalid={error !== ''}
          testID="servidor"
        />
      </Field>
      <Button
        block
        label={t('app.signIn.continue')}
        loading={busy}
        disabled={!text.trim()}
        onPress={() => void submit()}
        testID="continuar"
      />
    </Frame>
  )
}

interface ServerInfo {
  config: PublicConfig
  appInfo: AppInfo | null
}

function Credentials({ server, onChangeServer }: { server: string; onChangeServer: () => void }) {
  const query = useQuery({
    queryKey: ['servidor', server],
    queryFn: async ({ signal }): Promise<ServerInfo> => {
      const [config, appInfo] = await Promise.all([
        getPublicConfig(server, signal),
        getAppInfo(server, signal)
      ])
      return { config, appInfo }
    }
  })
  const footer = (
    <>
      <Text size="xs" color="mutedForeground">
        {serverName(server)}
      </Text>
      <Button variant="link" label={t('app.signIn.changeServer')} onPress={onChangeServer} />
    </>
  )
  if (query.data) return <SignInForm server={server} info={query.data} footer={footer} />
  return (
    <Frame title="Vjud" footer={footer}>
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Loading />
      )}
    </Frame>
  )
}

function SignInForm({
  server,
  info: { config, appInfo },
  footer
}: {
  server: string
  info: ServerInfo
  footer: React.ReactNode
}) {
  const styles = useStyles()
  const notice = useSession((state) => state.notice)
  const password = useRef<InputHandle>(null)
  const [email, setEmail] = useState('')
  const [secret, setSecret] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')
  const [attempts, setAttempts] = useState(0)
  // Which way is being used: the password's, or a provider's id.
  const [busy, setBusy] = useState<'password' | number | null>(null)

  const local = config['auth.local_login_enabled'] !== false
  const providers = (config['app.sso_providers'] ?? []).filter((provider) => !provider.disabled)
  const offered = appInfo?.oidc ? providers : []
  const validEmail = isEmail(email.trim()) || email.trim() === BUILT_IN

  const attempt = async (way: 'password' | number, enter: () => Promise<unknown>) => {
    setBusy(way)
    setError('')
    try {
      await enter()
    } catch (problem) {
      setError(errorMessage(problem))
      setAttempts((count) => count + 1)
    } finally {
      setBusy(null)
    }
  }

  const submit = () => {
    setSubmitted(true)
    const problem = !validEmail
      ? t('validation.invalidEmail')
      : !secret
        ? t('validation.passwordCannotBeEmpty')
        : ''
    if (problem) {
      setError(problem)
      setAttempts((count) => count + 1)
      return
    }
    void attempt('password', () => signIn(server, email.trim(), secret))
  }

  return (
    <Frame
      title={config['app.site_name'] || 'Vjud'}
      subtitle={t('auth.signIn')}
      error={error}
      attempts={attempts}
      footer={footer}
    >
      {notice && !error ? <NoteBox>{notice}</NoteBox> : null}
      {offered.length ? (
        <View style={styles.providers}>
          {offered.map((provider) => (
            <Button
              key={provider.id}
              block
              variant="outline"
              label={provider.name}
              leading={<ProviderLogo provider={provider} server={server} />}
              loading={busy === provider.id}
              disabled={busy !== null}
              onPress={() =>
                void attempt(provider.id, () => signInWithProvider(server, appInfo!, provider.id))
              }
            />
          ))}
        </View>
      ) : null}
      {offered.length && local ? (
        <View style={styles.divider}>
          <View style={styles.rule} />
          <Text size="xs" color="mutedForeground" uppercase>
            {t('auth.orContinueWith')}
          </Text>
          <View style={styles.rule} />
        </View>
      ) : null}
      {local ? (
        <>
          <View style={styles.fields}>
            <Field label={t('globals.terms.email')}>
              <Input
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                textContentType="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => password.current?.focus()}
                invalid={submitted && !validEmail}
                testID="email"
              />
            </Field>
            <Field label={t('globals.terms.password')}>
              <PasswordInput
                ref={password}
                value={secret}
                onChangeText={setSecret}
                returnKeyType="go"
                onSubmitEditing={submit}
                invalid={submitted && !secret}
                testID="senha"
              />
            </Field>
            <Button
              variant="link"
              label={t('auth.forgotPassword')}
              style={styles.forgot}
              onPress={() => router.push(routes.forgotPassword())}
            />
          </View>
          <Button
            block
            label={t('auth.signInButton')}
            loading={busy === 'password'}
            disabled={busy !== null}
            onPress={submit}
            testID="entrar"
          />
        </>
      ) : offered.length ? null : (
        <NoteBox tone="warning">{t('app.signIn.ssoOutdated')}</NoteBox>
      )}
    </Frame>
  )
}

function ProviderLogo({ provider, server }: { provider: SsoProvider; server: string }) {
  const styles = useStyles()
  if (!provider.logo_url) return null
  const uri = provider.logo_url.startsWith('/')
    ? `${server}${provider.logo_url}`
    : provider.logo_url
  return <Image source={{ uri }} style={styles.logo} contentFit="contain" />
}

const useStyles = createStyles((colors) => ({
  providers: { gap: space(3) },
  logo: { width: 20, height: 20 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  fields: { gap: space(3) },
  forgot: { alignSelf: 'flex-start' }
}))
