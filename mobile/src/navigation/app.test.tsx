import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, type Href } from 'expo-router'
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import * as files from '@/features/arquivos/files'
import { useNewChat } from '@/features/atendimento/nova/newChat'
import { showUnanswered } from '@/features/viajud/filing/order'
import { endSession } from '@/session'
import * as keychain from '@/session/keychain'
import { useLock } from '@/session/lock'
import { useSession } from '@/session/store'
import { useToasts } from '@/ui/toast'
import { signInAs } from '../../testes/render'
import { serve } from '../../testes/server'
import { openFromAnywhere } from './open'
import { mayOpen, screens } from './screens'

jest.mock('@/session/keychain', () => ({ read: jest.fn(), write: jest.fn(), remove: jest.fn() }))
jest.mock('@/session/services', () => ({ startServices: () => () => undefined }))
jest.mock('@/theme/fonts', () => ({ loadFonts: async () => undefined }))
// Sound and video have no half for the tests.
jest.mock('expo-audio', () => ({
  AudioQuality: {},
  IOSOutputFormat: {},
  createAudioPlayer: jest.fn(),
  setAudioModeAsync: jest.fn(),
  useAudioRecorder: () => ({})
}))
jest.mock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: () => ({}) }))
jest.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isConnected: true }),
  addNetworkStateListener: () => ({ remove: () => undefined })
}))

const CREDENTIAL = {
  kind: 'app',
  server: 'https://vjud.exemplo.invalid',
  token: 'vja_teste',
  expiresAt: '2027-01-21T12:00:00Z',
  userId: 7,
  email: 'helena@exemplo.invalid'
}
const AGENT = {
  id: 7,
  first_name: 'Helena',
  last_name: 'Duarte',
  email: 'helena@exemplo.invalid',
  roles: [],
  teams: []
}

// It loads every screen of the app.
jest.setTimeout(30_000)

/** open starts the whole app at an address, as who signed in with these permissions or as nobody. */
async function open(initialUrl: string, permissions?: string[]) {
  await AsyncStorage.setItem('vjud.instalado', '1')
  jest.mocked(keychain.read).mockResolvedValue(permissions ? JSON.stringify(CREDENTIAL) : null)
  useSession.setState(useSession.getInitialState())
  serve({ 'GET /api/v1/agents/me': { ...AGENT, permissions } })
  return renderRouter('./src/app', { initialUrl })
}

const isAt = (path: string) => waitFor(() => expect(screen).toHavePathname(path))

/** Every screen of the folder of who signed in, by the name of its file. */
const names = readdirSync(join(__dirname, '../app/(app)'), { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.tsx') && !file.includes('_layout'))
  .map((file) => file.replace(/\.tsx$/, ''))
const addressOf = (name: string) =>
  `/${name.replace('(abas)/', '').replace(/\/index$/, '')}`.replace(/\[\w+\]/, '12')
const addresses = names.map(addressOf)
const EVERYTHING = [
  'viajud:read',
  'viajud:write',
  'viajud:file',
  'viajud:manage',
  'conversations:read_all',
  'conversations:write',
  'contacts:read_all',
  'contacts:read',
  'contacts:write',
  'messages:read',
  'view:manage'
]

test('every screen says how it opens and what it needs', () => {
  const named = names.filter((name) => !name.startsWith('(abas)'))
  expect(Object.keys(screens).sort()).toEqual(named.sort())
})

test.each(Object.entries(screens).filter(([, { needs }]) => needs))(
  'a link to %s shows nothing to who may not see it',
  async (name, { needs }) => {
    const app = await open(
      addressOf(name),
      EVERYTHING.filter((own) => !mayOpen(needs, [own]))
    )
    expect(await screen.findByText('Permissão negada')).toBeOnTheScreen()
    expect(app.getPathname()).toBe(addressOf(name))
  }
)

test('no gesture closes the review of an order to a court', () => {
  const orders = Object.entries(screens).filter(([, { needs }]) => needs === 'viajud:file')
  expect(orders).toHaveLength(4)
  for (const [, { options }] of orders)
    expect(options).toEqual({ presentation: 'fullScreenModal', gestureEnabled: false })
})

test('what is opened from outside takes the place of a form or a file, and only of them', async () => {
  await open('/', EVERYTHING)
  await isAt('/inicio')
  await act(async () => router.push('/contatos/12'))
  await act(async () => router.push('/contatos/novo'))
  await act(async () => router.push('/arquivo'))
  await act(async () => openFromAnywhere('/processo/12'))
  await isAt('/processo/12')
  await act(async () => router.back())
  await isAt('/contatos/12')

  await act(async () => openFromAnywhere('/processo/13'))
  await act(async () => router.back())
  await isAt('/contatos/12')
  await act(async () => openFromAnywhere('/intimacoes'))
  await isAt('/intimacoes')
  // Nothing is left over the tabs.
  expect(router.canDismiss()).toBe(false)
})

test('an order without an answer stays under what is opened from outside, and is not forgotten', async () => {
  await open('/', EVERYTHING)
  await isAt('/inicio')
  const kept = {
    kind: 'eprocFiling',
    ids: [12, 13],
    server: useSession.getState().credential?.server,
    userId: AGENT.id,
    since: Date.now()
  }
  await AsyncStorage.setItem('vjud.pedido', JSON.stringify(kept))
  await act(async () => showUnanswered())
  await isAt('/protocolo/eproc')
  // A tab would take it away.
  await act(async () => openFromAnywhere('/intimacoes'))
  await isAt('/protocolo/eproc')
  await act(async () => router.push('/conferencia/12'))
  await act(async () => openFromAnywhere('/contatos/12'))
  await isAt('/contatos/12')
  expect(await AsyncStorage.getItem('vjud.pedido')).not.toBeNull()
  await act(async () => router.back())
  await isAt('/conferencia/12')
  await act(async () => router.back())
  await isAt('/protocolo/eproc')
  expect(await screen.findByText('#13')).toBeOnTheScreen()
})

test('a link to a tab the person does not have goes nowhere, and says so', async () => {
  await open('/', ['conversations:read'])
  await isAt('/conversas')
  await act(async () => openFromAnywhere('/intimacoes'))
  await isAt('/conversas')
  expect(useToasts.getState().items).toMatchObject([{ tone: 'error', text: 'Permissão negada' }])
})

test('no address opens a screen for who did not sign in', async () => {
  const app = await open('/processo/12')
  await isAt('/entrar')
  for (const address of addresses) {
    await act(async () => router.push(address as Href))
    expect({ address, open: app.getPathname() }).toEqual({ address, open: '/entrar' })
  }
})

test('no screen breaks when the server answers nothing it asked for', async () => {
  const app = await open('/', EVERYTHING)
  await isAt('/inicio')
  // The empty chat is with somebody. Without them, its address leads to where they are chosen.
  useNewChat.setState({
    target: {
      inbox: 1,
      contact: null,
      number: '+5511988887777',
      country: 'BR',
      firstName: 'Tereza',
      lastName: ''
    }
  })
  const broken: string[] = []
  for (const address of addresses) {
    await act(async () => router.push(address as Href))
    await act(async () => jest.advanceTimersByTime(500))
    if (app.getPathname() !== address) broken.push(`${address} opens ${app.getPathname()}`)
    if (screen.queryByText(/parou de funcionar/)) broken.push(`${address} breaks`)
    await act(async () => router.dismissTo('/inicio'))
  }
  expect(broken).toEqual([])
})

test.each([
  { permissions: ['viajud:read'], first: '/inicio' },
  { permissions: ['conversations:read_assigned'], first: '/conversas' },
  { permissions: [], first: '/mais' }
])(
  'with $permissions the app starts at $first, signed in before or now',
  async ({ permissions, first }) => {
    await open('/', permissions)
    await isAt(first)
    await act(() => endSession())
    await isAt('/entrar')
    await act(async () => signInAs(permissions))
    await isAt(first)
  }
)

test('the app opens without the files of the last time, and the lock covers any screen', async () => {
  const clear = jest.spyOn(files, 'clearFiles')
  await open('/contatos/novo', EVERYTHING)
  expect(clear).toHaveBeenCalled()
  await isAt('/contatos/novo')
  await act(async () => useLock.setState({ locked: true }))
  expect(screen.getByText('VJud bloqueado')).toBeOnTheScreen()
  await act(async () => useLock.setState({ locked: false }))
})

test('a link opens its screen with the first tab under it, and who leaves does not come back to it', async () => {
  await open('/processo/12', ['viajud:read'])
  await isAt('/processo/12')
  await act(async () => router.back())
  await isAt('/inicio')

  await act(async () => router.push('/processo/12'))
  await act(() => endSession())
  await isAt('/entrar')
  expect(router.canGoBack()).toBe(false)
})
