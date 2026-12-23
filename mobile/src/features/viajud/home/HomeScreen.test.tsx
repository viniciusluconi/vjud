import { Stack } from 'expo-router'
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library'
import { Text } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { queryClient } from '@/api/queries'
import type { ViajudHome } from '@/api/types/viajud'
import { useNetwork } from '@/realtime/network'
import { useToasts } from '@/ui/toast'
import { AppFrame, openOptions, signInAs } from '../../../../testes/render'
import { Refusal, serve } from '../../../../testes/server'
import { COURTS, courtList, viajudHome } from '../../../../testes/viajud'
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
  expect(await screen.findByText('Cumpridas hoje')).toBeOnTheScreen()
  await act(async () => jest.advanceTimersByTime(5000))
  expect(await screen.findByText('Algo deu errado')).toBeOnTheScreen()
  expect(asked.filter(({ what }) => what === HOME).length).toBeLessThanOrEqual(2)
  expect(failures).toBeLessThanOrEqual(4)
})

test('a number opens the list it counts, already filtered', async () => {
  await open(
    viajudHome({
      pendentes: { erro: count(3, { projudi: 1, eproc: 2 }), novas: count(2, { eproc_tjsc: 2 }) }
    })
  )
  // With one court the line leads to its list; with several it asks which.
  await fireEvent.press(await screen.findByRole('button', { name: 'Com erro: 3' }))
  expect(openOptions()).toEqual(['TJPR · Projudi', 'TJPR · eproc'])
  await fireEvent.press(within(screen.getByTestId('folha')).getByText('2 intimações'))
  await waitFor(() =>
    expect(screen).toHavePathnameWithParams('/intimacoes?tribunal=eproc&filtro=erro')
  )
  await act(async () => screen.getByText('Lista de intimações'))
})

test('the only court of a line is opened by the line, and a line without cases opens nothing', async () => {
  await open(viajudHome({ pendentes: { novas: count(2, { eproc_tjsc: 2 }) } }))
  await fireEvent.press(await screen.findByLabelText('A conferir: 0'))
  expect(screen).toHavePathname('/inicio')
  await fireEvent.press(button('Novas: 2'))
  expect(screen).toHavePathnameWithParams('/intimacoes?tribunal=eproc_tjsc&filtro=novas')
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

test('a day with nothing near and nothing wrong says so', async () => {
  await open(viajudHome())
  expect(await screen.findByText('Nenhum prazo à frente')).toBeOnTheScreen()
  expect(screen.getByText('Nenhuma intimação com erro')).toBeOnTheScreen()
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

test('a court is read again with its appeal court, unless it already is being read', async () => {
  const listas = {
    projudi: courtList({ atualizando: true }),
    eproc: courtList(),
    eproc_tjpr_2g: courtList(),
    eproc_tjsc: courtList()
  }
  const asked = await open(viajudHome({ listas }))
  expect(await screen.findByLabelText('Atualizar lista · TJPR · Projudi')).toBeDisabled()
  await fireEvent.press(button('Atualizar lista · TJPR · eproc'))
  expect(asked.find(({ what }) => what === REFRESH)?.body).toEqual({
    sistemas: ['eproc', 'eproc_tjpr_2g']
  })
})

test('who only reads sees the courts, without what the server would refuse', async () => {
  await open(viajudHome(), { permissions: ['viajud:read'] })
  expect(await screen.findByText('Tribunais')).toBeOnTheScreen()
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
  expect(await screen.findByText('Cumpridas hoje')).toBeOnTheScreen()
})

test('a court is never called by its code while its name is on the way', async () => {
  let name: (state: object) => void = () => undefined
  await open(viajudHome({ pendentes: { erro: count(3, { projudi: 1, eproc_tjsc: 2 }) } }), {
    routes: { [STATE]: () => new Promise((resolve) => (name = resolve)) }
  })
  expect(await screen.findByLabelText('Carregando')).toBeOnTheScreen()
  expect(screen.queryByText(/eproc_tjsc/)).toBeNull()
  await act(async () => name({ robo: true, sistemas: COURTS }))
  await fireEvent.press(await screen.findByRole('button', { name: 'Com erro: 3' }))
  expect(openOptions()).toEqual(['TJPR · Projudi', 'TJSC · eproc'])
})

test('a failed update keeps the numbers and says so', async () => {
  let failing = false
  await open(() => {
    if (failing) throw new Refusal(500, 'O servidor falhou.')
    return viajudHome({ pendentes: { todas: count(71, { projudi: 71 }) } })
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
  expect(screen.queryByText('Tribunais')).toBeNull()
  await act(async () => signInAs(['viajud:read', 'viajud:manage']))
  expect(screen.getByText(/Administrador › Viajud › Tribunais/)).toBeOnTheScreen()
})

test('what each person settled only shows when the server sends it, with more than one', async () => {
  const person = (nome: string) => ({
    nome,
    hoje: 1,
    ontem: 0,
    semana: 2,
    semana_anterior: 0,
    mes: 1234,
    mes_anterior: 0
  })
  await open(viajudHome({ cumpridas: { equipe: [person('Helena'), person('Rafael')] } }))
  expect(await screen.findByLabelText('Helena, Hoje: 1, Na semana: 2, No mês: 1.234')).toBeTruthy()
})

describe('the chart', () => {
  const serie = viajudHome().cumpridas.serie.map((day, index) => ({
    ...day,
    peticoes: index === 29 ? 2 : 0,
    renuncias: index === 28 ? 3 : 0
  }))

  test('tells each day to who does not see it', async () => {
    await open(viajudHome({ cumpridas: { serie } }))
    const chart = await screen.findByLabelText(/Intimações cumpridas por dia/)
    expect(chart).toHaveAccessibilityValue({
      text: '22/12/2026, Petições protocoladas: 2, Prazos renunciados: 0'
    })
    await fireEvent(chart, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } })
    expect(chart).toHaveAccessibilityValue({
      text: '21/12/2026, Petições protocoladas: 0, Prazos renunciados: 3'
    })
    expect(within(chart).getByText('21/12/2026')).toBeOnTheScreen()
  })

  test('is also a table, from the last day back', async () => {
    await open(viajudHome({ cumpridas: { serie } }))
    await fireEvent.press(await screen.findByRole('button', { name: 'Ver tabela' }))
    const days = screen.getAllByLabelText(/^\d\d\/\d\d\/2026, Petições/)
    expect(days).toHaveLength(30)
    expect(days[1]).toHaveProp(
      'accessibilityLabel',
      '21/12/2026, Petições protocoladas: 0, Prazos renunciados: 3, Total: 3'
    )
    // What is seen is shorter: the year is the same for them all.
    expect(screen.getByText('21/12')).toBeOnTheScreen()
    await fireEvent.press(button('Ver gráfico'))
    expect(screen.getByLabelText(/Intimações cumpridas por dia/)).toBeOnTheScreen()
  })

  test('says when nothing was settled, instead of drawing nothing', async () => {
    await open(viajudHome())
    expect(
      await screen.findByText('Nenhuma intimação cumprida nos últimos 30 dias')
    ).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: 'Ver tabela' })).toBeNull()
  })
})
