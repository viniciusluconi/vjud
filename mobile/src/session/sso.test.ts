import * as WebBrowser from 'expo-web-browser'

import type { AppInfo } from '@/api/types/account'
import { serve } from '../../testes/server'
import { signInWithProvider } from './sso'
import { useSession } from './store'

jest.mock('./keychain', () => ({ read: jest.fn(), write: jest.fn(), remove: jest.fn() }))
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }))

const SERVER = 'https://vjud.exemplo.invalid'
const EXCHANGE = 'POST /api/v1/app/oidc/exchange'
const APP: AppInfo = { session: true, oidc: true, push: false }
const browser = jest.mocked(WebBrowser.openAuthSessionAsync)

/** comesBack is the provider's page returning to the app, given the request it was opened with. */
const comesBack = (answer: (state: string) => string) =>
  browser.mockImplementation(async (address) => {
    const next = decodeURIComponent(address.split('next=')[1]!)
    const state = next.split('state=')[1]!
    return { type: 'success', url: `vjud://entrar?${answer(state)}` } as never
  })

const enter = () => signInWithProvider(SERVER, APP, 3)

let asked: ReturnType<typeof serve>
beforeEach(() => {
  useSession.setState(useSession.getInitialState())
  asked = serve({
    [EXCHANGE]: {
      token: 'vja_abc',
      expires_at: '2027-01-21T12:00:00Z',
      user: { id: 7, email: 'helena@exemplo.invalid' }
    },
    'GET /api/v1/agents/me': { id: 7, first_name: 'Helena', permissions: ['viajud:read'] }
  })
})

test('the code that comes back is exchanged once, with what only this phone knows', async () => {
  comesBack((state) => `code=abc&state=${state}`)
  expect(await enter()).toBe(true)
  const exchanges = asked.filter(({ what }) => what === EXCHANGE)
  expect(exchanges).toHaveLength(1)
  expect(exchanges[0]!.body).toMatchObject({ code: 'abc', verifier: expect.any(String) })
  // The page of the provider only gets a digest of it.
  const { verifier } = exchanges[0]!.body as { verifier: string }
  expect(browser.mock.calls[0]![0]).not.toContain(verifier)
  expect(useSession.getState().status).toBe('signedIn')
})

test('an answer to another request is refused', async () => {
  comesBack(() => 'code=abc&state=outro')
  await expect(enter()).rejects.toThrow('Falha ao entrar')
  expect(asked).toEqual([])
})

test('a refusal of the provider says why, and closing the page says nothing', async () => {
  comesBack((state) => `error=oidc_no_account&state=${state}`)
  await expect(enter()).rejects.toThrow(/conta/i)
  browser.mockResolvedValue({ type: 'cancel' } as never)
  expect(await enter()).toBe(false)
  expect(asked).toEqual([])
})
