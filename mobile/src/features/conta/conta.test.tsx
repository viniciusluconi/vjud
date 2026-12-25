import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import * as ImagePicker from 'expo-image-picker'
import * as LocalAuthentication from 'expo-local-authentication'

import type { AppSession } from '@/api/types/account'
import { onFirstScreen } from '@/features/avisos/push'
import { useSession } from '@/session'
import * as keychain from '@/session/keychain'
import { useToasts } from '@/ui/toast'
import { openOptions, renderUi, signInAs } from '../../../testes/render'
import { guard, openWith, router } from '../../../testes/router'
import { Dropped, Refusal, serve } from '../../../testes/server'
import { DevicesScreen } from './DevicesScreen'
import { MoreScreen } from './MoreScreen'
import { ProfileScreen } from './ProfileScreen'

jest.mock('expo-router', () => jest.requireActual('../../../testes/router'))
jest.mock('@/features/avisos/push', () => ({ onFirstScreen: jest.fn() }))
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }))
jest.mock('expo-local-authentication', () => ({
  AuthenticationType: { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 },
  isEnrolledAsync: jest.fn(),
  supportedAuthenticationTypesAsync: jest.fn(),
  authenticateAsync: jest.fn()
}))
jest.mock('@/session/keychain', () => ({ read: jest.fn(), write: jest.fn(), remove: jest.fn() }))
jest.mock('@/lib/files', () => ({ readBytes: async () => new TextEncoder().encode('foto') }))

const phone = jest.mocked(LocalAuthentication)
const AVAILABILITY = 'PUT /api/v1/agents/me/availability'

const ME = {
  id: 7,
  first_name: 'Helena',
  last_name: 'Duarte',
  email: 'helena@exemplo.invalid',
  avatar_url: '/uploads/antiga',
  availability_status: 'online',
  roles: null,
  permissions: null,
  teams: []
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const start = (element: Parameters<typeof fireEvent.press>[0]) =>
  act(async () => void fireEvent.press(element))
const notices = () => useToasts.getState().items.map(({ text }) => text)
const agent = () => useSession.getState().agent!

beforeEach(() => {
  openWith()
  useToasts.setState({ items: [] })
  phone.isEnrolledAsync.mockResolvedValue(true)
  phone.supportedAuthenticationTypesAsync.mockResolvedValue([2])
  phone.authenticateAsync.mockResolvedValue({ success: true })
})

/** openMore draws the tab for someone with these permissions. */
async function openMore(permissions: string[] = [], routes: Record<string, unknown> = {}) {
  signInAs(permissions)
  useSession.setState({ lockEnabled: false })
  const asked = serve({
    'GET /api/v1/notifications/stats': { unread_count: 3, total_count: 9 },
    'GET /api/v1/agents/me': ME,
    ...routes
  })
  await renderUi(<MoreScreen />)
  await screen.findByText('3')
  return asked
}

test('what was not read is said along with the way to the notifications', async () => {
  await openMore()
  await fireEvent.press(button('Notificações: 3'))
  expect(router.navigate).toHaveBeenCalledWith('/notificacoes')
})

test('each person sees only the ways to what they may open', async () => {
  await openMore(['viajud:read'])
  expect(button('Cálculo')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Contatos' })).toBeNull()
  await fireEvent.press(button('Aprendizado'))
  expect(router.navigate).toHaveBeenCalledWith('/aprendizado')
  await screen.unmount()

  await openMore(['contacts:read_all'])
  expect(button('Contatos')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Cálculo' })).toBeNull()
})

test('Juno is there for everyone, and the media of all conversations for who reads messages', async () => {
  await openMore()
  await fireEvent.press(button('Juno'))
  expect(router.navigate).toHaveBeenLastCalledWith('/juno')
  expect(screen.queryByRole('button', { name: 'Mídia' })).toBeNull()
  await screen.unmount()

  await openMore(['messages:read'])
  await fireEvent.press(button('Mídia'))
  expect(router.navigate).toHaveBeenLastCalledWith('/midias')
})

test('a notification touched to open the app can open from this tab too', async () => {
  await openMore()
  expect(onFirstScreen).toHaveBeenCalled()
})

test('the list of phones is only of the app’s own session', async () => {
  await openMore()
  expect(button('Aparelhos conectados')).toBeOnTheScreen()
  await act(async () =>
    useSession.setState({
      credential: { kind: 'web', server: '', session: '', csrf: '', userId: 7, email: '' }
    })
  )
  expect(screen.queryByRole('button', { name: 'Aparelhos conectados' })).toBeNull()
})

test('being away and giving the answers back to the team follow the server', async () => {
  const asked = await openMore([], {
    [AVAILABILITY]: ({ body }: { body: { status: string } }) => ({
      availability_status: body.status
    })
  })
  const away = () => screen.getByRole('switch', { name: 'Ausente' })
  const reassign = () => screen.getByRole('switch', { name: /^Reatribuir respostas/ })
  await fireEvent.press(reassign())
  expect(away()).toBeChecked()
  expect(reassign()).toBeChecked()
  await fireEvent.press(reassign())
  expect(away()).toBeChecked()
  await fireEvent.press(away())
  expect(away()).not.toBeChecked()
  expect(asked.filter(({ what }) => what === AVAILABILITY).map(({ body }) => body)).toEqual([
    { status: 'away_and_reassigning', source: 'user' },
    { status: 'away_manual', source: 'user' },
    { status: 'online', source: 'user' }
  ])
})

test('an absence the server refuses goes back, with the reason', async () => {
  await openMore([], {
    [AVAILABILITY]: () => {
      throw new Refusal(500, 'Algo deu errado')
    }
  })
  await fireEvent.press(screen.getByRole('switch', { name: 'Ausente' }))
  expect(screen.getByRole('switch', { name: 'Ausente' })).not.toBeChecked()
  expect(notices()).toEqual(['Algo deu errado'])
})

test('Face ID is only offered where it is set up', async () => {
  phone.isEnrolledAsync.mockResolvedValue(false)
  await openMore()
  expect(screen.queryByRole('switch', { name: /Face ID/ })).toBeNull()
})

test('turning Face ID on or off asks for it first', async () => {
  await openMore()
  const lock = async () => screen.findByRole('switch', { name: 'Pedir Face ID ao abrir' })
  phone.authenticateAsync.mockResolvedValueOnce({ success: false, error: 'user_cancel' })
  await fireEvent.press(await lock())
  expect(keychain.write).not.toHaveBeenCalled()
  expect(await lock()).not.toBeChecked()

  await fireEvent.press(await lock())
  expect(keychain.write).toHaveBeenLastCalledWith('vjud.sessao', expect.any(String), true)
  expect(await lock()).toBeChecked()
})

test('when the iPhone cannot protect the entry, the entry is kept without Face ID', async () => {
  await openMore()
  jest.mocked(keychain.write).mockRejectedValueOnce(new Error('no biometrics'))
  await fireEvent.press(await screen.findByRole('switch', { name: 'Pedir Face ID ao abrir' }))
  expect(keychain.write).toHaveBeenLastCalledWith('vjud.sessao', expect.any(String), false)
  expect(useSession.getState().lockEnabled).toBe(false)
  expect(notices()).toEqual(['Não foi possível mudar o uso do Face ID agora. Tente de novo.'])
})

test('leaving asks first', async () => {
  const asked = await openMore([], { 'DELETE /api/v1/app/sessions/current': true })
  await start(button('Sair'))
  await fireEvent.press(button('Cancelar'))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull())
  expect(useSession.getState().status).toBe('signedIn')
  await start(button('Sair'))
  await fireEvent.press(screen.getAllByRole('button', { name: 'Sair' }).at(-1)!)
  await waitFor(() => expect(useSession.getState().status).toBe('signedOut'))
  expect(asked.map(({ what }) => what)).toContain('DELETE /api/v1/app/sessions/current')
})

// ---------------------------------------------------------------- photo

/** choosePhoto touches the photo and takes one of the library in the menu it opens. */
async function choosePhoto() {
  await start(button('Mudar a foto'))
  await start(button('Escolher uma foto'))
  await waitFor(() => expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled())
}

async function openProfile(routes: Record<string, unknown> = {}) {
  signInAs([], { avatar_url: '/uploads/antiga' })
  const asked = serve({ 'GET /api/v1/agents/me': ME, ...routes })
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///corte.jpg', mimeType: 'image/jpeg', width: 600, height: 600 }]
  })
  await renderUi(<ProfileScreen />)
  return asked
}

test('a photo is chosen, seen and only then sent', async () => {
  const asked = await openProfile({
    'PUT /api/v1/agents/me': { ...ME, avatar_url: '/uploads/nova' }
  })
  expect(button('Salvar alterações')).toBeDisabled()
  await choosePhoto()
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
    expect.objectContaining({ allowsEditing: true, aspect: [1, 1] })
  )
  expect(asked).toEqual([])
  await fireEvent.press(button('Salvar alterações'))
  expect(asked[0]?.form).toContain('name="files"; filename="foto.jpeg"')
  expect(agent().avatar_url).toBe('/uploads/nova')
  expect(notices()).toEqual(['Alterações salvas'])
  expect(button('Salvar alterações')).toBeDisabled()
})

test('a refused photo stays there to try again', async () => {
  await openProfile({
    'PUT /api/v1/agents/me': () => {
      throw new Refusal(400, 'O tipo de arquivo não é uma imagem')
    }
  })
  await choosePhoto()
  await fireEvent.press(button('Salvar alterações'))
  expect(notices()).toEqual(['O tipo de arquivo não é uma imagem'])
  expect(button('Salvar alterações')).toBeEnabled()
  expect(agent().avatar_url).toBe('/uploads/antiga')
})

test('removing the photo asks first', async () => {
  const asked = await openProfile({ 'DELETE /api/v1/agents/me/avatar': true })
  await start(button('Mudar a foto'))
  await start(button('Remover foto'))
  expect(await screen.findByText('Remover a sua foto?')).toBeOnTheScreen()
  expect(asked).toEqual([])
  await fireEvent.press(button('Remover foto'))
  await waitFor(() => expect(agent().avatar_url).toBeNull())
  expect(notices()).toEqual(['Foto removida'])
  await start(button('Mudar a foto'))
  expect(openOptions()).toEqual(['Tirar uma foto', 'Escolher uma foto'])
})

test('a photo that was not saved is not lost without asking, and can be given up', async () => {
  const asked = await openProfile()
  await choosePhoto()
  const leave = jest.fn()
  await act(async () => void guard?.({ repeat: leave }))
  expect(screen.getByText('Descartar a foto escolhida?')).toBeOnTheScreen()
  await fireEvent.press(screen.getAllByRole('button', { name: 'Cancelar' }).at(-1)!)
  await waitFor(() => expect(screen.queryByText('Descartar a foto escolhida?')).toBeNull())
  expect(leave).not.toHaveBeenCalled()

  await fireEvent.press(button('Cancelar'))
  expect(button('Voltar')).toBeOnTheScreen()
  expect(button('Salvar alterações')).toBeDisabled()
  expect(guard).toBeNull()
  expect(asked).toEqual([])
})

test('without an answer it looks at how the photo is now', async () => {
  const asked = await openProfile({
    'PUT /api/v1/agents/me': () => {
      throw new Dropped()
    },
    'GET /api/v1/agents/me': { ...ME, avatar_url: '/uploads/nova' }
  })
  await choosePhoto()
  await fireEvent.press(button('Salvar alterações'))
  await waitFor(() => expect(agent().avatar_url).toBe('/uploads/nova'))
  expect(asked.filter(({ what }) => what === 'PUT /api/v1/agents/me')).toHaveLength(1)
})

// ---------------------------------------------------------------- phones

const session = (id: number, fields: Partial<AppSession> = {}): AppSession => ({
  id,
  device_name: `iPhone ${id}`,
  device_model: 'iPhone 16',
  app_version: '1.0.0',
  created_at: '2026-12-01T12:00:00Z',
  last_used_at: '2026-12-22T17:05:00Z',
  expires_at: '2027-01-21T12:00:00Z',
  current: false,
  ...fields
})

test('this phone comes first, and any other can be ended after a question', async () => {
  signInAs([])
  const sessions = [session(1), session(2, { current: true })]
  const asked = serve({
    'GET /api/v1/app/sessions': () => sessions,
    'DELETE /api/v1/app/sessions/1': () => sessions.shift() && true
  })
  await renderUi(<DevicesScreen />)
  expect((await screen.findAllByText(/^iPhone \d$/)).map(({ props }) => props.children)).toEqual([
    'iPhone 2',
    'iPhone 1'
  ])
  expect(screen.getByText('Este aparelho')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: 'Encerrar · iPhone 2' })).toBeNull()

  await start(button('Encerrar · iPhone 1'))
  expect(screen.getByText('Encerrar o acesso em iPhone 1?')).toBeOnTheScreen()
  expect(asked).toHaveLength(1)
  await fireEvent.press(button('Encerrar'))
  await waitFor(() => expect(screen.queryByText('iPhone 1')).toBeNull())
  expect(notices()).toEqual(['Acesso encerrado.'])
})
