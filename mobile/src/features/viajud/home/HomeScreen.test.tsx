import { Stack } from 'expo-router'
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { Text } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { queryClient } from '@/api/queries'
import type { ViajudHome } from '@/api/types/viajud'
import { useNetwork } from '@/realtime/network'
import { useToasts } from '@/ui/toast'
import { AppFrame, signInAs } from '../../../../testes/render'
import { Refusal, serve } from '../../../../testes/server'
import { COURTS, viajudHome } from '../../../../testes/viajud'
import { homeQuery, resetCourts } from '../courts'
import { HomeScreen } from './HomeScreen'

const STATE = 'GET /api/v1/viajud/estado'
const HOME = 'GET /api/v1/viajud/inicio'
const REFRESH = 'POST /api/v1/viajud/listas/atualizar'

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const count = (total: number, courts: Record<string, number>) => ({ total, por_sistema: courts })

/** open draws the home over a server that answers with this summary. */
async function open(
  home: ViajudHome | (() => ViajudHome),
  {
    permissions = ['viajud:read', 'viajud:write'],
    courts = COURTS,
    routes = {}
  }: { permissions?: string[]; courts?: typeof COURTS; routes?: Parameters<typeof serve>[0] } = {}
) {
  signInAs(permissions)
  useNetwork.setState({ online: true })
  useToasts.setState({ items: [] })
  resetCourts()
  const asked = serve({
    [STATE]: { robo: true, sistemas: courts },
    [HOME]: home,
    [REFRESH]: { iniciados: ['projudi'], situacao: { projudi: 'na_fila' } },
    'GET /api/v1/notifications/stats': { unread_count: 0, total_count: 0 },
    ...routes
  })
  await renderRouter(
    {
      _layout: () => (
        <GestureHandlerRootView>
          <Stack screenOptions={{ headerShown: false }} />
        </GestureHandlerRootView>
      ),
      inicio: HomeScreen,
      intimacoes: () => <Text>Lista de intimações</Text>,
      'processo/[id]': () => <Text>Processo</Text>
    },
    { initialUrl: '/inicio', wrapper: AppFrame }
  )
  return asked
}

test('when the courts cannot be read the day still shows, with a notice, and nothing is asked without end', async () => {
  let failures = 0
  const asked = await open(viajudHome(), {
    routes: {
      [STATE]: () => {
        failures++
        throw new Refusal(500, 'Algo deu errado')
      }
    }
  })
  expect(await screen.findByText('Próximos prazos')).toBeOnTheScreen()
  await act(async () => jest.advanceTimersByTime(5000))
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  expect(asked.filter(({ what }) => what === HOME).length).toBeLessThanOrEqual(2)
  expect(failures).toBeLessThanOrEqual(4)
})

test('a deadline opens its case, and says when it ends', async () => {
  const next = { sistema: 'projudi', estado: 'nova', responsavel: null } as const
  await open(
    viajudHome({
      proximas: [
        {
          ...next,
          id: 3,
          numero: '1',
          evento: 'Decisão',
          data: '2026-12-22',
          dias: 0,
          tipo: 'prazo'
        },
        { ...next, id: 4, numero: '2', evento: '', data: '2026-12-27', dias: 5, tipo: 'ciencia' }
      ]
    })
  )
  expect(await screen.findByText('Em 5 dias · Último dia da ciência')).toBeOnTheScreen()
  expect(button('1, Hoje, 22/12/2026, Decisão')).toBeOnTheScreen()
  await fireEvent.press(button(/Decisão/))
  expect(screen).toHavePathname('/processo/3')
})

test('a day with nothing near says so', async () => {
  await open(viajudHome())
  expect(await screen.findByText('Nenhum prazo à frente')).toBeOnTheScreen()
})

test('asking for the lists sends one order, and reads how it is going', async () => {
  const asked = await open(viajudHome())
  await fireEvent.press(await screen.findByRole('button', { name: 'Atualizar listas' }))
  expect(asked.filter(({ what }) => what === REFRESH)).toMatchObject([{ body: { todas: true } }])
  expect(useToasts.getState().items.map(({ text }) => text)).toEqual([
    'Atualizando as listas, uma de cada vez…'
  ])
  await waitFor(() => expect(asked.filter(({ what }) => what === HOME)).toHaveLength(2))
})

test('who only reads does not see what the server would refuse', async () => {
  await open(viajudHome(), { permissions: ['viajud:read'] })
  expect(await screen.findByText('Próximos prazos')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: /Atualizar/ })).toBeNull()
})

test('the first failure offers another try', async () => {
  let failing = true
  await open(() => {
    if (failing) throw new Refusal(500, 'Não foi possível acessar os dados do Viajud.')
    return viajudHome()
  })
  expect(await screen.findByText('Não foi possível acessar os dados do Viajud.')).toBeOnTheScreen()
  failing = false
  await fireEvent.press(button('Tentar novamente'))
  expect(await screen.findByText('Próximos prazos')).toBeOnTheScreen()
})

test('a court is never called by its code while its name is on the way', async () => {
  let name: (state: object) => void = () => undefined
  const next = {
    id: 3,
    numero: '1',
    sistema: 'eproc_tjsc',
    evento: '',
    data: '2026-12-27',
    dias: 5
  }
  const proximas = [{ ...next, tipo: 'prazo', estado: 'nova', responsavel: null }] as const
  await open(viajudHome({ proximas: [...proximas] }), {
    routes: { [STATE]: () => new Promise((resolve) => (name = resolve)) }
  })
  expect(await screen.findByLabelText('Carregando')).toBeOnTheScreen()
  expect(screen.queryByText(/eproc_tjsc/)).toBeNull()
  await act(async () => name({ robo: true, sistemas: COURTS }))
  expect(await screen.findByText(/TJSC/)).toBeOnTheScreen()
})

test('a failed update keeps the numbers and says so', async () => {
  let failing = false
  await open(() => {
    if (failing) throw new Refusal(500, 'O servidor falhou.')
    return viajudHome({ prazos: { hoje: count(71, { projudi: 71 }) } })
  })
  expect(await screen.findByText('71')).toBeOnTheScreen()
  failing = true
  await act(() => queryClient.refetchQueries({ queryKey: homeQuery.queryKey }))
  expect(await screen.findByText('O servidor falhou.')).toBeOnTheScreen()
  expect(screen.getByText('71')).toBeOnTheScreen()
})

test('without any access it says so, and only tells a manager where to register one', async () => {
  const courts = COURTS.map((court) => ({ ...court, configurado: false }))
  await open(viajudHome(), { courts })
  expect(await screen.findByText('Nenhum tribunal conectado')).toBeOnTheScreen()
  expect(screen.queryByText(/Administrador › Viajud/)).toBeNull()
  await act(async () => signInAs(['viajud:read', 'viajud:manage']))
  expect(screen.getByText(/Administrador › Viajud › Tribunais/)).toBeOnTheScreen()
})
