import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, type Href } from 'expo-router'
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { endSession } from '@/session'
import * as keychain from '@/session/keychain'
import { useSession } from '@/session/store'
import { signInAs } from '../../testes/render'
import { serve } from '../../testes/server'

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

/** Every address of the folder of who signed in. */
const addresses = readdirSync(join(__dirname, '../app/(app)'), { recursive: true })
  .map(String)
  .filter((file) => file.endsWith('.tsx') && !file.includes('_layout'))
  .map((file) => `/${file.replace(/\.tsx$|\/index\.tsx$/, '').replace('(abas)/', '')}`)
  .map((path) => path.replace(/\[\w+\]/, '12'))

test('no address opens a screen for who did not sign in', async () => {
  const app = await open('/processo/12')
  await isAt('/entrar')
  for (const address of addresses) {
    await act(async () => router.push(address as Href))
    expect({ address, open: app.getPathname() }).toEqual({ address, open: '/entrar' })
  }
})

test('no screen breaks when the server answers nothing it asked for', async () => {
  const app = await open('/', [
    'viajud:read',
    'viajud:write',
    'viajud:file',
    'viajud:manage',
    'conversations:read_all'
  ])
  await isAt('/inicio')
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
