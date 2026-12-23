import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'

import { useSession } from '@/session'
import { signInWithProvider } from '@/session/sso'
import { useToasts } from '@/ui/toast'
import { renderUi } from '../../../testes/render'
import { openWith, router } from '../../../testes/router'
import { Refusal, serve } from '../../../testes/server'
import { ForgotPasswordScreen } from './ForgotPasswordScreen'
import { SignInScreen } from './SignInScreen'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('@/session/keychain', () => ({ read: jest.fn(), write: jest.fn(), remove: jest.fn() }))
jest.mock('@/session/sso', () => ({ signInWithProvider: jest.fn() }))

const SERVER = 'https://vjud.exemplo.invalid'
const ENTER = 'POST /api/v1/app/sessions'
const INFO = 'GET /api/v1/app/info'
const APP = { session: true, oidc: true, push: false }
const GOOGLE = { id: 3, name: 'Google', logo_url: '/images/google-logo.svg' }

const button = (name: string) => screen.getByRole('button', { name })
const field = (name: string) => screen.getByLabelText(name)

/** open draws the entrance of an office, or the question of which one it is when there is no address yet. */
async function open({
  server = SERVER,
  config = {},
  routes = {}
}: { server?: string; config?: object; routes?: Record<string, unknown> } = {}) {
  await AsyncStorage.clear()
  if (server) await AsyncStorage.setItem('vjud.servidor', server)
  useSession.setState({ ...useSession.getInitialState(), status: 'signedOut' })
  openWith()
  const asked = serve({
    'GET /api/v1/config': {
      'app.site_name': 'Duarte Advocacia',
      'app.sso_providers': [],
      'auth.local_login_enabled': true,
      ...config
    },
    [INFO]: APP,
    ...routes
  })
  await renderUi(<SignInScreen />)
  if (server) await screen.findByText('Duarte Advocacia')
  return asked
}

test('the address of the office is asked for once, and nothing is asked of one without https', async () => {
  const asked = await open({ server: '' })
  await fireEvent.changeText(field('Endereço do servidor'), 'http://vjud.exemplo.invalid')
  await fireEvent.press(button('Continuar'))
  expect(screen.getByText(/^Escreva o endereço completo/)).toBeOnTheScreen()
  expect(asked).toEqual([])

  await fireEvent.changeText(field('Endereço do servidor'), 'vjud.exemplo.invalid/')
  await fireEvent.press(button('Continuar'))
  expect(await screen.findByText('Duarte Advocacia')).toBeOnTheScreen()
  expect(await AsyncStorage.getItem('vjud.servidor')).toBe(SERVER)
})

test('what is missing is told before anything is sent', async () => {
  const asked = await open()
  await fireEvent.changeText(field('E-mail'), 'helena')
  await fireEvent.press(button('Entrar'))
  expect(screen.getByText('Endereço de e-mail inválido')).toBeOnTheScreen()
  await fireEvent.changeText(field('E-mail'), 'helena@exemplo.invalid')
  await fireEvent.press(button('Entrar'))
  expect(screen.getByText('A senha não pode estar vazia')).toBeOnTheScreen()
  expect(asked.map(({ what }) => what)).not.toContain(ENTER)
})

test('a refused password is told, and it can be tried again', async () => {
  const asked = await open({
    routes: {
      [ENTER]: () => {
        throw new Refusal(400, 'E-mail ou senha inválidos.')
      }
    }
  })
  await fireEvent.changeText(field('E-mail'), ' helena@exemplo.invalid ')
  await fireEvent.changeText(field('Senha'), 'errada')
  await fireEvent.press(button('Entrar'))
  expect(await screen.findByText('E-mail ou senha inválidos.')).toBeOnTheScreen()
  expect(asked.find(({ what }) => what === ENTER)?.body).toMatchObject({
    email: 'helena@exemplo.invalid',
    password: 'errada'
  })
  expect(button('Entrar')).toBeEnabled()
  expect(field('Senha').props).toMatchObject({ value: 'errada', secureTextEntry: true })
  expect(useSession.getState().status).toBe('signedOut')
})

test('an office without passwords only offers its providers', async () => {
  await open({ config: { 'auth.local_login_enabled': false, 'app.sso_providers': [GOOGLE] } })
  expect(screen.queryByLabelText('Senha')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()
  await fireEvent.press(button('Google'))
  expect(signInWithProvider).toHaveBeenCalledWith(SERVER, APP, 3)
})

test('a server from before the app does not offer what it cannot do', async () => {
  const old = {
    [INFO]: () => {
      throw new Refusal(404, 'Route not found')
    }
  }
  await open({ config: { 'app.sso_providers': [GOOGLE] }, routes: old })
  expect(screen.queryByRole('button', { name: 'Google' })).toBeNull()
  expect(button('Entrar')).toBeOnTheScreen()
  await screen.unmount()
  await open({
    config: { 'auth.local_login_enabled': false, 'app.sso_providers': [GOOGLE] },
    routes: old
  })
  expect(screen.getByText(/ainda não permite entrar no app por este meio/)).toBeOnTheScreen()
})

test('another office can be chosen, and the last one is forgotten', async () => {
  await open()
  expect(screen.getByText('vjud.exemplo.invalid')).toBeOnTheScreen()
  await fireEvent.press(button('Trocar de servidor'))
  expect(field('Endereço do servidor')).toBeOnTheScreen()
  await waitFor(async () => expect(await AsyncStorage.getItem('vjud.servidor')).toBeNull())
})

test('the link to a new password goes to the e-mail, and the screen goes back', async () => {
  await AsyncStorage.setItem('vjud.servidor', SERVER)
  useToasts.setState({ items: [] })
  openWith()
  const asked = serve({ 'POST /api/v1/agents/reset-password': true })
  await renderUi(<ForgotPasswordScreen />)
  await fireEvent.changeText(field('E-mail'), 'helena')
  await fireEvent.press(button('Enviar link de redefinição'))
  expect(screen.getByText('Endereço de e-mail inválido')).toBeOnTheScreen()
  expect(asked).toEqual([])

  await fireEvent.changeText(field('E-mail'), 'helena@exemplo.invalid')
  expect(screen.queryByText('Endereço de e-mail inválido')).toBeNull()
  await fireEvent.press(button('Enviar link de redefinição'))
  await waitFor(() => expect(router.back).toHaveBeenCalled())
  expect(asked[0]?.body).toEqual({ email: 'helena@exemplo.invalid' })
  expect(useToasts.getState().items[0]?.text).toMatch(/^Verifique seu e-mail/)
})
