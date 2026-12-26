import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, Stack, type Href } from 'expo-router'
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { Text } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { queryClient, watchApp } from '@/api/queries'
import type { CourtLists, ViajudCase } from '@/api/types/viajud'
import { endSession } from '@/session'
import { useNetwork } from '@/realtime/network'
import { useToasts } from '@/ui/toast'
import { AppFrame, openOptions, signInAs } from '../../../../testes/render'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import {
  COURTS,
  courtCase,
  courtList,
  notice,
  PETITION,
  readyCase,
  waiver
} from '../../../../testes/viajud'
import { resetCourts, viajudKeys } from '../courts'
import { NoticesScreen } from './NoticesScreen'

const STATE = 'GET /api/v1/viajud/estado'
const QUEUE = 'GET /api/v1/viajud/fila'
const REFRESH = 'POST /api/v1/viajud/listas/atualizar'
const PROCESS = 'POST /api/v1/viajud/processar'
const WRITER = ['viajud:read', 'viajud:write', 'viajud:file']

const LISTS: CourtLists = {
  projudi: courtList({ total: 36 }),
  eproc: courtList({ total: 25 }),
  eproc_tjpr_2g: courtList({ total: 1 }),
  eproc_tjsc: courtList({ total: 3 })
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.press(button(name))
const lists = (asked: Asked[]) =>
  asked.filter(({ what }) => what === QUEUE).map(({ query }) => query.sistema)
/** The court whose list is open. */
const court = () =>
  screen.getByRole('button', { name: /^TJ/, selected: true }).props.accessibilityLabel
const cases = () =>
  screen.queryAllByRole('checkbox').map((box) => /000\d+/.exec(box.props.accessibilityLabel)?.[0])

interface Server {
  items?: ViajudCase[] | (() => ViajudCase[])
  lists?: CourtLists
  courts?: typeof COURTS
  permissions?: string[]
  online?: boolean
  /** The court whose list was open the last time. */
  lastCourt?: string
  routes?: Parameters<typeof serve>[0]
}

/** open draws the list at an address, over a server with these cases. */
async function open(
  url: string,
  {
    items = [courtCase(1)],
    lists = LISTS,
    courts = COURTS,
    permissions = WRITER,
    online = true,
    lastCourt,
    routes
  }: Server = {}
) {
  await endSession()
  if (lastCourt) await AsyncStorage.setItem('vjud.ultimoTribunal', lastCourt)
  signInAs(permissions)
  useNetwork.setState({ online })
  useToasts.setState({ items: [] })
  resetCourts()
  const asked = serve({
    [STATE]: { robo: true, sistemas: courts },
    [QUEUE]: () => ({ itens: typeof items === 'function' ? items() : items, listas: lists }),
    'GET /api/v1/notifications/stats': { unread_count: 0, total_count: 0 },
    'GET /api/v1/agents/compact': [],
    ...routes
  })
  await renderRouter(
    {
      _layout: () => (
        <GestureHandlerRootView>
          <Stack screenOptions={{ headerShown: false }} />
        </GestureHandlerRootView>
      ),
      intimacoes: NoticesScreen,
      'processo/[id]': () => <Text>Página do processo</Text>
    },
    { initialUrl: url, wrapper: AppFrame }
  )
  return asked
}

const go = (route: Href) => act(async () => router.navigate(route))

beforeEach(() => AsyncStorage.clear())

describe('the court', () => {
  test('without one in the address, the last one used opens', async () => {
    const asked = await open('/intimacoes', { lastCourt: 'eproc_tjsc' })
    await waitFor(() => expect(court()).toBe('TJSC · eproc, 3'))
    await waitFor(() => expect(lists(asked)).toEqual(['eproc_tjsc']))
  })

  test('the first one with an access opens when the last one lost it', async () => {
    await open('/intimacoes', { lastCourt: 'eproc_tjrs' })
    await waitFor(() => expect(court()).toBe('TJPR · Projudi, 36'))
  })

  test('every court with an access is one touch away, with its appeal court counted in it', async () => {
    const asked = await open('/intimacoes?tribunal=projudi')
    await screen.findByText('26')
    const courts = screen.getAllByRole('button', { name: /^TJ/ })
    expect(courts.map((tab) => tab.props.accessibilityLabel)).toEqual([
      'TJPR · Projudi, 36',
      'TJPR · eproc, 26',
      'TJSC · eproc, 3'
    ])
    await press('TJSC · eproc, 3')
    await waitFor(() => expect(court()).toBe('TJSC · eproc, 3'))
    await waitFor(() => expect(lists(asked)).toEqual(['projudi', 'eproc_tjsc']))
    expect(await AsyncStorage.getItem('vjud.ultimoTribunal')).toBe('eproc_tjsc')
  })

  test('nothing is said of its access before it is known', async () => {
    const routes = { [QUEUE]: () => new Promise(() => {}) }
    await open('/intimacoes?tribunal=projudi', { routes })
    expect(await screen.findByLabelText('Carregando a lista…')).toBeOnTheScreen()
    expect(screen.queryByText(/ainda não foi cadastrado/)).toBeNull()
    expect(screen.queryByText('0')).toBeNull()
  })

  test('without any access it says so', async () => {
    const courts = COURTS.map((court) => ({ ...court, configurado: false }))
    await open('/intimacoes', { courts })
    expect(await screen.findByText('Nenhum tribunal conectado')).toBeOnTheScreen()
  })
})

describe('the filters', () => {
  const broken = courtCase(2, { status: 'erro', mensagem: 'O tribunal não respondeu.' })
  const items = [courtCase(1), broken, courtCase(3, { bloqueado_por: 7, bloqueado_nome: 'Helena' })]

  test('the one of a link shows what it promised, and is used once', async () => {
    await open('/intimacoes?tribunal=projudi&filtro=erro', { items })
    await waitFor(() => expect(cases()).toEqual(['0001202']))
    expect(button('Com erro, 1')).toBeSelected()
    expect(screen).toHavePathnameWithParams('/intimacoes?tribunal=projudi')

    await press('Limpar filtros')
    expect(cases()).toHaveLength(3)
    await go('/intimacoes?tribunal=projudi&filtro=erro')
    await waitFor(() => expect(cases()).toEqual(['0001202']))
  })

  test('only the ones with something show, each with its number of notices', async () => {
    const two = courtCase(4, {
      intimacoes: [notice(), notice()],
      renuncia_atos: [waiver(), waiver()]
    })
    await open('/intimacoes?tribunal=projudi', { items: [two, broken] })
    expect(await screen.findByText('3 intimações em 2 processos')).toBeOnTheScreen()
    expect(button('Todas, 3')).toBeSelected()
    expect(button('Novas, 2')).toBeOnTheScreen()
    expect(screen.queryByRole('button', { name: /^Peça pronta/ })).toBeNull()
  })

  test('a search without results offers the way back', async () => {
    await open('/intimacoes?tribunal=projudi', { items })
    await waitFor(() => expect(cases()).toHaveLength(3))
    await fireEvent.changeText(
      screen.getByLabelText('Pesquisar por número, parte, intimação ou responsável'),
      'helena'
    )
    expect(cases()).toEqual(['0001203'])
    await fireEvent.changeText(screen.getByDisplayValue('helena'), 'nada disso')
    expect(screen.getByText('Nenhum processo encontrado')).toBeOnTheScreen()
    await fireEvent.press(screen.getAllByRole('button', { name: 'Limpar filtros' })[1]!)
    expect(cases()).toHaveLength(3)
  })

  test('the order and the situations of the court are in one menu', async () => {
    const unread = courtCase(5, {
      intimacoes: [
        notice({ situacao: 'ciencia', final_prazo: '', ultimo_dia_ciencia: '22/12/2026' })
      ]
    })
    await open('/intimacoes?tribunal=projudi', { items: [courtCase(1), unread] })
    await waitFor(() => expect(cases()).toEqual(['0001205', '0001201']))
    await press('Ordem e situação')
    expect(button('Prazo')).toBeSelected()
    // The one in use turns around.
    await press('Prazo')
    await waitFor(() => expect(cases()).toEqual(['0001201', '0001205']))
    await press('Ordem e situação, com alterações')
    expect(screen.getByText('Prazo mais distante primeiro')).toBeOnTheScreen()
    await press('Aguardando ciência')
    await waitFor(() => expect(cases()).toEqual(['0001201']))
  })
})

describe('a case', () => {
  test('opens from its card, and its next step only opens the review', async () => {
    const asked = await open('/intimacoes?tribunal=projudi', { items: [readyCase(9)] })
    await fireEvent.press(await screen.findByText('0001209-00.2026.8.16.0999'))
    expect(screen).toHavePathname('/processo/9')
    expect(asked.every(({ what }) => what.startsWith('GET'))).toBe(true)
  })

  test('each notice of Projudi has its own waiver; the rest goes with the first', async () => {
    const item = readyCase(9, {
      intimacoes: [notice({ evento: 'Despacho' }), notice({ evento: 'Sentença' })],
      renuncia_atos: [waiver({ chave: 'a', pode: true }), waiver({ chave: 'b', pode: true })]
    })
    await open('/intimacoes?tribunal=projudi', { items: [item] })
    expect(await screen.findByText('Sentença')).toBeOnTheScreen()
    expect(screen.getAllByText('Peça pronta', { exact: true })).toHaveLength(3)
    expect(button(/^Assinar e protocolar no Projudi · 0001209/)).toBeOnTheScreen()
    expect(screen.getAllByRole('button', { name: /^Renunciar prazo · / })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Mais ações do processo/ })).toHaveLength(1)
  })

  test('a running deadline says what happened, without a tooltip', async () => {
    await open('/intimacoes?tribunal=projudi', { items: [readyCase(9, { prazo_correndo: true })] })
    expect(await screen.findByText(/O sistema abriu a intimação e o protocolo/)).toBeOnTheScreen()
  })

  test('a petition that left the notice on the list is told apart, and may be made again', async () => {
    const filed = {
      protocolo: 'Evento 9',
      estado_protocolo: 'cumprido',
      prazo_aberto: true
    } as const
    const item = readyCase(9, { sistema: 'eproc', bloqueado_por: 7, ...filed })
    await open('/intimacoes?tribunal=eproc&filtro=conferir', { items: [item, courtCase(1)] })
    expect(await screen.findByText('Prazo ainda aberto')).toBeOnTheScreen()
    expect(screen.getByText(/mas o tribunal ainda mostra esta intimação/)).toBeOnTheScreen()
    expect(cases()).toHaveLength(1)
    await press('Mais ações do processo 0001209-00.2026.8.16.0999')
    expect(openOptions()).toContain('Gerar de novo com os autos já baixados')
  })

  test('who only reads can see, download and copy, and nothing else', async () => {
    const items = [readyCase(9), courtCase(1)]
    await open('/intimacoes?tribunal=projudi', { items, permissions: ['viajud:read'] })
    expect(await screen.findByRole('button', { name: /^Ver peça · 0001209/ })).toBeOnTheScreen()
    await press('Mais ações do processo 0001209-00.2026.8.16.0999')
    expect(openOptions()).toEqual(['Baixar arquivos (ZIP)'])
    for (const action of [/Gerar/, /Reservar/, /Protocolar/, /Atualizar lista/]) {
      expect(screen.queryByRole('button', { name: action })).toBeNull()
    }
  })
})

test('the menu of a case shows that its files are being gathered, and still opens', async () => {
  const menu = 'Mais ações do processo 0001209-00.2026.8.16.0999'
  await open('/intimacoes?tribunal=projudi', {
    items: [readyCase(9)],
    routes: { 'POST /api/v1/viajud/zip': () => new Promise(() => {}) }
  })
  await fireEvent.press(await screen.findByRole('button', { name: menu }))
  await press('Baixar arquivos (ZIP)')
  expect(button(menu)).toBeBusy()
  expect(button(menu)).toBeEnabled()
})

test('a manager takes over the case of someone else, unless the server would refuse', async () => {
  const items = [readyCase(9, { bloqueado_por: 9, bloqueado_nome: 'Rafael' })]
  const offered = async (permissions: string[]) => {
    await open('/intimacoes?tribunal=projudi', { items, permissions })
    await fireEvent.press(await screen.findByRole('button', { name: /^Mais ações do processo/ }))
    return openOptions()
  }
  expect(await offered(['viajud:read', 'viajud:write', 'viajud:manage'])).toEqual([
    'Baixar arquivos (ZIP)',
    'Assumir o processo',
    'Liberar para a equipe'
  ])
  await screen.unmount()
  expect(await offered(['viajud:read', 'viajud:manage'])).toEqual(['Baixar arquivos (ZIP)'])
})

describe('the selection', () => {
  const taken = courtCase(6, { bloqueado_por: 9, bloqueado_nome: 'Rafael' })

  test('takes the free cases, hides behind filters and goes in one order', async () => {
    const items = [courtCase(1), readyCase(2), taken]
    const asked = await open('/intimacoes?tribunal=projudi', {
      items,
      routes: { [PROCESS]: { enfileirados: ['1', '2'], bloqueados: [], ignorados: [] } }
    })
    const box = (name: RegExp) => screen.getByRole('checkbox', { name })
    await waitFor(() => expect(cases()).toHaveLength(3))
    expect(box(/0001206/)).toBeDisabled()
    await fireEvent.press(box(/0001201/))
    expect(screen.getByText('1 selecionado')).toBeOnTheScreen()

    await press('Mais ações')
    await fireEvent.press(screen.getByRole('button', { name: 'Selecionar todos os 2 processos' }))
    await screen.findByText('2 selecionados')
    await press('Peça pronta, 1')
    expect(cases()).toEqual(['0001202'])
    await press('Gerar peças')
    expect(asked.find(({ what }) => what === PROCESS)?.body).toEqual({ ids: [1, 2], modo: 'gerar' })
    await waitFor(() => expect(screen.queryByText('2 selecionados')).toBeNull())
  })

  test('only offers what the selected cases take', async () => {
    const items = [readyCase(1, { arquivos: [PETITION], tem_coleta: false }), courtCase(2)]
    await open('/intimacoes?tribunal=projudi', { items })
    await waitFor(() => expect(cases()).toHaveLength(2))
    await fireEvent.press(screen.getByRole('checkbox', { name: /0001202/ }))
    await press('Mais ações')
    expect(openOptions()).toEqual([
      'Só baixar os autos',
      'Reservar para mim',
      'Selecionar todos os 2 processos'
    ])
    await fireEvent.press(button('Fechar'))
    await fireEvent.press(screen.getByRole('checkbox', { name: /0001201/ }))
    await press('Mais ações')
    expect(openOptions()).toEqual([
      'Assinar e protocolar',
      'Só baixar os autos',
      'Baixar arquivos de 1 (ZIP)',
      'Reservar para mim'
    ])
  })

  test('a case that is no longer free leaves it when the list is read again', async () => {
    let items = [courtCase(1), courtCase(2)]
    await open('/intimacoes?tribunal=projudi', { items: () => items })
    await waitFor(() => expect(cases()).toHaveLength(2))
    await fireEvent.press(screen.getByRole('checkbox', { name: /0001201/ }))
    await fireEvent.press(screen.getByRole('checkbox', { name: /0001202/ }))
    items = [courtCase(1, { bloqueado_por: 9, bloqueado_nome: 'Rafael' }), courtCase(2)]
    await act(() => queryClient.invalidateQueries({ queryKey: viajudKeys.queues }))
    expect(await screen.findByText('1 selecionado')).toBeOnTheScreen()
  })
})

describe('reading it', () => {
  test('the first failure offers another try, with the other courts still there', async () => {
    let failing = true
    const items = () => {
      if (failing) throw new Refusal(500, 'Não foi possível acessar os dados do Viajud.')
      return [courtCase(1)]
    }
    await open('/intimacoes?tribunal=projudi', { items })
    expect(
      await screen.findByText('Não foi possível acessar os dados do Viajud.')
    ).toBeOnTheScreen()
    expect(screen.getByRole('button', { name: 'TJSC · eproc' })).toBeOnTheScreen()
    failing = false
    await press('Tentar novamente')
    await waitFor(() => expect(cases()).toHaveLength(1))
  })

  test('without connection it says so, and is read by itself when it comes back', async () => {
    const stop = watchApp()
    const items = () => {
      if (!useNetwork.getState().online) throw new Dropped()
      return [courtCase(1)]
    }
    await open('/intimacoes?tribunal=projudi', { items, online: false })
    expect(await screen.findByText('Confira a sua conexão e tente de novo.')).toBeOnTheScreen()
    await act(async () => useNetwork.setState({ online: true }))
    await waitFor(() => expect(cases()).toHaveLength(1))
    stop()
  })

  test('a failed update keeps the list and says so', async () => {
    let failing = false
    const items = () => {
      if (failing) throw new Refusal(500, 'O servidor falhou.')
      return [courtCase(1)]
    }
    await open('/intimacoes?tribunal=projudi', { items })
    await waitFor(() => expect(cases()).toHaveLength(1))
    failing = true
    await act(() => queryClient.invalidateQueries({ queryKey: viajudKeys.queues }))
    expect(await screen.findByText('O servidor falhou.')).toBeOnTheScreen()
    expect(cases()).toHaveLength(1)
  })

  test('an empty list offers the reading at the court to who can ask for it', async () => {
    const routes = { [REFRESH]: { iniciados: ['eproc'], situacao: {} } }
    const asked = await open('/intimacoes?tribunal=eproc', { items: [], routes })
    expect(await screen.findByText('Nenhuma intimação nesta lista')).toBeOnTheScreen()
    await fireEvent.press(screen.getAllByRole('button', { name: 'Atualizar lista' })[1]!)
    expect(asked.find(({ what }) => what === REFRESH)?.body).toEqual({
      sistemas: ['eproc', 'eproc_tjpr_2g']
    })
  })

  test('the warnings of a reading unfold', async () => {
    const warned = {
      ...LISTS,
      projudi: courtList({ avisos: ['Carregadas 100 de 240 intimações.'] })
    }
    await open('/intimacoes?tribunal=projudi', { lists: warned })
    await fireEvent.press(await screen.findByRole('button', { name: '1 aviso' }))
    expect(screen.getByText('Carregadas 100 de 240 intimações.')).toBeOnTheScreen()
  })

  test('an incomplete reading keeps the list and says what the court did not show', async () => {
    const avisos = ['O Projudi mostrou 100 de 240 intimações.', 'Um processo sem número.']
    const partial = { ...LISTS, projudi: courtList({ mensagem: 'parcial', avisos }) }
    await open('/intimacoes?tribunal=projudi', { lists: partial })
    expect(
      await screen.findByText(/^Leitura incompleta .*: O Projudi mostrou 100 de 240 intimações\.$/)
    ).toBeOnTheScreen()
    expect(screen.getByText(/^Última leitura completa: /)).toBeOnTheScreen()
    expect(button('1 aviso')).toBeOnTheScreen()
    expect(cases()).toHaveLength(1)
  })

  test('a stopped login says why, and where to fix it only to who can', async () => {
    const suspenso = { tipo: 'senha', mensagem: 'Senha recusada.', retomar_em: null, manual: true }
    const stopped = { ...LISTS, projudi: courtList({ navegador: { suspenso } }) }
    await open('/intimacoes?tribunal=projudi', { lists: stopped })
    expect(await screen.findByText('Senha recusada.')).toBeOnTheScreen()
    expect(cases()).toHaveLength(1)
    expect(screen.queryByText(/Administração › Viajud/)).toBeNull()
    await act(async () => signInAs([...WRITER, 'viajud:manage']))
    expect(screen.getByText(/Administração › Viajud › Tribunais/)).toBeOnTheScreen()
  })

  test('when the courts are not known, it says why and offers another try', async () => {
    await open('/intimacoes', {
      routes: {
        [STATE]: () => {
          throw new Refusal(500, 'O banco não respondeu.')
        }
      }
    })
    expect(await screen.findByText('O banco não respondeu.')).toBeOnTheScreen()
    expect(screen.queryByText('Nenhum tribunal conectado')).toBeNull()
  })
})
