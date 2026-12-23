import AsyncStorage from '@react-native-async-storage/async-storage'
import { router } from 'expo-router'
import { AppState, type AppStateStatus } from 'react-native'

import { queryClient } from '@/api/queries'
import { clearFiles } from '@/features/arquivos/files'
import { unansweredSince } from '@/features/viajud/filing/order'
import { disconnect, useConnection } from '@/realtime/socket'
import { signInAs } from '../../testes/render'
import { Refusal, serve } from '../../testes/server'
import { endSession, signOut } from './index'
import { useLock } from './lock'
import { startServices } from './services'
import { useSession } from './store'

jest.mock('expo-router', () => jest.requireActual('../../testes/router'))
jest.mock('./keychain', () => ({ read: jest.fn(), write: jest.fn(), remove: jest.fn() }))
jest.mock('@/features/avisos/push', () => ({ watchPush: () => () => undefined }))
jest.mock('@/features/arquivos/files', () => ({ clearFiles: jest.fn() }))
jest.mock('@/realtime/socket', () => ({
  ...jest.requireActual('@/realtime/socket'),
  connect: jest.fn(),
  disconnect: jest.fn(),
  pause: jest.fn(),
  resume: jest.fn()
}))

const AGENT = { id: 7, first_name: 'Helena', last_name: 'Duarte', roles: [], teams: [] }
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))
let stop = () => {}

beforeEach(() => {
  signInAs(['viajud:read', 'viajud:file'])
  serve({ 'GET /api/v1/agents/me': { ...AGENT, permissions: ['viajud:read'] } })
})
afterEach(() => {
  stop()
  jest.restoreAllMocks()
})

test('a session ended from another phone takes the app off the screen', async () => {
  serve({
    'GET /api/v1/agents/me': () => {
      throw new Refusal(401, 'Sessão inválida ou expirada')
    }
  })
  stop = startServices()
  useConnection.setState({ connecting: true })
  await settle()
  expect(useSession.getState()).toMatchObject({
    status: 'signedOut',
    notice: 'Sua sessão terminou. Entre de novo.'
  })
})

test('leaving the app covers it, and coming back reads what the person may do', async () => {
  const listeners: ((state: AppStateStatus) => void)[] = []
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, listener) => {
    listeners.push(listener as (state: AppStateStatus) => void)
    return { remove: () => undefined }
  })
  useSession.setState({ lockEnabled: true })
  stop = startServices()
  listeners.forEach((change) => change('background'))
  expect(useLock.getState().locked).toBe(true)
  listeners.forEach((change) => change('active'))
  await settle()
  expect(useSession.getState().agent?.permissions).toEqual(['viajud:read'])
})

test('an order to a court the app was closed in the middle of is told when it opens', async () => {
  const { credential } = useSession.getState()
  const kept = {
    kind: 'eprocWaiver',
    ids: [12],
    server: credential?.server,
    userId: 7,
    since: 1797000000000
  }
  await AsyncStorage.setItem('vjud.pedido', JSON.stringify(kept))
  stop = startServices()
  await settle()
  expect(router.navigate).toHaveBeenCalledWith(
    expect.objectContaining({ pathname: '/renuncia/eproc' })
  )
  expect(unansweredSince('eprocWaiver', [12])).toBe(kept.since)
})

test('who leaves closes the live connection first, or its end would be taken for the end of a session', async () => {
  stop = startServices()
  const order: string[] = []
  jest.mocked(disconnect).mockImplementation(() => void order.push('connection'))
  serve({ 'DELETE /api/v1/app/sessions/current': () => void order.push('session') })
  await signOut()
  expect(order.slice(0, 2)).toEqual(['connection', 'session'])
})

test('nothing of who leaves stays for the next one', async () => {
  queryClient.setQueryData(['processo', 12], { numero: '0001234-55.2026.8.16.0999' })
  await endSession()
  expect(queryClient.getQueryCache().getAll()).toEqual([])
  expect(clearFiles).toHaveBeenCalled()
})
