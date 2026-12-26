import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import { queryClient } from '@/api/queries'
import type { CaseDetail, FilingRecord } from '@/api/types/viajud'
import { useOpenFile } from '@/features/arquivos/open'
import { routes } from '@/navigation/routes'
import { endSession } from '@/session'
import { useToasts } from '@/ui/toast'
import { openOptions, renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { caseDetail, COURTS, notice, PETITION, waiver } from '../../../../testes/viajud'
import { viajudKeys } from '../courts'
import { CaseScreen } from './CaseScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

const BASE = '/api/v1/viajud'
const CASE = `GET ${BASE}/processos/12`
const PROCESS = `POST ${BASE}/processar`
const READER = ['viajud:read']
const WRITER = [...READER, 'viajud:write']
const LAWYER = [...WRITER, 'viajud:file']

let asked: Asked[]
const sent = () => asked.filter(({ what }) => what.startsWith('POST'))
const toasts = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.press(button(name))
/** A tab is read with how many it has: "Petições, 1". */
const tab = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}(, \\d+)?$`) })
const openTab = (name: string) => fireEvent.press(tab(name))
const activeTab = () =>
  screen.getAllByRole('button').find(({ props }) => props.accessibilityState?.selected)?.props
    .accessibilityLabel

const ready = {
  status: 'concluido',
  versao: 2,
  analise_atual: true,
  tem_coleta: true,
  bloqueado_por: 7,
  bloqueado_nome: 'Helena Duarte',
  arquivos: [PETITION],
  resultado: {
    cliente: 'Móveis Exemplo',
    parte_contraria: 'José Exemplo',
    providencia: 'Requerer a penhora.',
    gerar_peca: true
  }
} as const satisfies Partial<CaseDetail>

interface Options {
  permissions?: string[]
  tab?: string
  routes?: Parameters<typeof serve>[0]
}

/** open draws the page of a case with these fields; `item` may also change from one reading to the next. */
async function open(
  item: Partial<CaseDetail> | (() => Partial<CaseDetail>),
  { permissions = LAWYER, tab, routes }: Options = {}
) {
  await endSession()
  signInAs(permissions)
  useToasts.setState({ items: [] })
  openWith({ id: '12', ...(tab ? { aba: tab } : {}) })
  asked = serve({
    [`GET ${BASE}/estado`]: { robo: true, sistemas: COURTS },
    'GET /api/v1/agents/compact': [],
    [CASE]: () => caseDetail(12, typeof item === 'function' ? item() : item),
    ...routes
  })
  await renderUi(<CaseScreen />)
}

const refresh = () =>
  act(async () => {
    await queryClient.invalidateQueries({ queryKey: viajudKeys.case(12) })
  })

describe('opening', () => {
  test('a ready petition opens on it, with what can be done next', async () => {
    await open(ready)
    expect(await screen.findByText('Móveis Exemplo × José Exemplo')).toBeVisible()
    expect(activeTab()).toBe('Peça')
    expect(screen.getByText('Peça pronta')).toBeVisible()
    expect(screen.getByText('Você')).toBeVisible()
    await press(/^Assinar e protocolar no Projudi/)
    // The review sends; this page only opens it.
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/protocolo/projudi',
      params: { ids: '12' }
    })
    expect(sent()).toEqual([])
  })

  test('the address may ask for a tab, when it exists', async () => {
    await open(ready, { tab: 'analise' })
    expect(await screen.findByText('Requerer a penhora.')).toBeVisible()
    expect(activeTab()).toBe('Análise')
    // Asked for once: the same tab may be asked for again later.
    expect(router.setParams).toHaveBeenCalledWith({ aba: undefined })
    await screen.unmount()
    await open(ready, { tab: 'autos' })
    await screen.findByText('Peça pronta')
    expect(activeTab()).toBe('Peça')
  })

  test("the court's own deadline comes before the one the analysis worked out", async () => {
    const prazo = { termo_final_estimado: '15/01/2027', base_legal: 'CPC, art. 1.003, § 5º.' }
    const resultado = { ...ready.resultado, prazo }
    await open({ ...ready, resultado }, { tab: 'analise' })
    expect(await screen.findByText(/^Data informada pelo tribunal\./)).toBeVisible()
    expect(screen.queryByText('Prazo estimado')).toBeNull()
    expect(screen.queryByText('15/01/2027')).toBeNull()
    expect(screen.getByText(/CPC, art\. 1\.003/)).toBeVisible()
    await screen.unmount()

    const intimacoes = [notice({ final_prazo: '', ultimo_dia_ciencia: '28/12/2026' })]
    await open({ ...ready, intimacoes, resultado }, { tab: 'analise' })
    expect(await screen.findByText('15/01/2027')).toBeVisible()
    expect(screen.getByText('Confira sempre o prazo no sistema do tribunal.')).toBeVisible()
  })

  test('an update never changes the open tab', async () => {
    let status: CaseDetail['status'] = 'analisando'
    await open(() => ({ ...ready, status }))
    await screen.findByText('Em análise')
    await openTab('Intimações')
    status = 'concluido'
    await refresh()
    expect(await screen.findByText('Peça pronta')).toBeVisible()
    expect(activeTab()).toBe('Intimações, 1')
  })

  test('a case that is not there says so, and can be tried again', async () => {
    let found = false
    await open(ready, {
      routes: {
        [CASE]: () => {
          if (!found) throw new Refusal(404, 'Processo não encontrado.')
          return caseDetail(12, ready)
        }
      }
    })
    expect(await screen.findByText('Processo não encontrado.')).toBeVisible()
    found = true
    await press('Tentar novamente')
    expect(await screen.findByText('Peça pronta')).toBeVisible()
  })

  test('when an update fails, the case stays on the screen under the notice', async () => {
    let down = false
    await open(() => {
      if (down) throw new Refusal(500, 'Não foi possível acessar os dados do Viajud.')
      return ready
    })
    await screen.findByText('Peça pronta')
    down = true
    await refresh()
    expect(await screen.findByText('Não foi possível acessar os dados do Viajud.')).toBeVisible()
    expect(screen.getByText('Móveis Exemplo × José Exemplo')).toBeVisible()
  })
})

test('a download holds nothing else', async () => {
  let done: (value: unknown) => void = () => undefined
  await open(
    {
      ...ready,
      arquivos: [PETITION, { ...PETITION, nome: 'Petição.docx', caminho: 'a.docx', tipo: 'docx' }]
    },
    {
      tab: 'peca',
      routes: { [`POST ${BASE}/zip`]: () => new Promise((resolve) => (done = resolve)) }
    }
  )
  await fireEvent.press(await screen.findByRole('button', { name: 'Baixar todos' }))
  expect(button('Baixar todos')).toBeBusy()
  expect(button(/^Assinar e protocolar no Projudi/)).toBeEnabled()
  await act(async () => done(null))
})

describe('who may do what', () => {
  test('a manager who may not write is not offered what the server would refuse', async () => {
    const held = { ...ready, bloqueado_por: 9, bloqueado_nome: 'Rafael' }
    await open(held, { permissions: ['viajud:read', 'viajud:write', 'viajud:manage'] })
    await screen.findByText('Peça pronta')
    await press(/^Mais ações do processo/)
    expect(openOptions()).toContain('Assumir o processo')
    await screen.unmount()
    await open(held, { permissions: ['viajud:read', 'viajud:manage'] })
    await screen.findByText('Peça pronta')
    expect(screen.queryByRole('button', { name: /^Mais ações do processo/ })).toBeNull()
  })

  test('a reader sees the case and no button that changes it', async () => {
    await open({ ...ready, orientacao: 'Pedir urgência.' }, { permissions: READER })
    await screen.findByText('Peça pronta')
    expect(screen.queryByRole('button', { name: /protocolar|Liberar|Mais ações/ })).toBeNull()
    expect(screen.queryByText('Ajustar a peça')).toBeNull()
    expect(screen.getByText('Pedir urgência.')).toBeVisible()
    expect(screen.queryByPlaceholderText(/^Ex\.: pedir busca de endereço/)).toBeNull()
    expect(button('Abrir a peça')).toBeEnabled()
  })

  test('while someone else holds the case, a writer reads and does not change', async () => {
    await open({ ...ready, bloqueado_por: 9, bloqueado_nome: 'Rafael Moreira' })
    expect(await screen.findByText(/^Rafael Moreira está trabalhando neste processo/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /protocolar|Mais ações/ })).toBeNull()
    expect(screen.getByLabelText('O que deve mudar na peça')).toBeDisabled()
  })

  test('nothing is offered while the petition is on its way to the court', async () => {
    await open({ ...ready, status: 'protocolando', mensagem: 'Assinando os PDFs.' })
    expect(await screen.findByText('Assinando os PDFs.')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: /protocolar|Cancelar|Mais ações|Liberar/ })
    ).toBeNull()
  })
})

describe('writing about the case', () => {
  const queued = { enfileirados: ['0001'], bloqueados: [], ignorados: [] }

  test('an orientation not saved yet goes along with the petition asked for', async () => {
    await open({ status: 'nova' }, { tab: 'peca', routes: { [PROCESS]: queued } })
    const field = await screen.findByPlaceholderText(/^Ex\.: pedir busca de endereço/)
    await fireEvent.changeText(field, 'Pedir a citação por carta.')
    await press(/^Baixar os autos e gerar a peça/)
    await waitFor(() => expect(toasts()).toEqual(['success: Processo na fila para gerar a peça.']))
    expect(sent().map(({ body }) => body)).toEqual([
      { ids: [12], modo: 'gerar', orientacao: 'Pedir a citação por carta.' }
    ])
  })

  test('once saved, the text of the server counts again', async () => {
    let saved = 'Antiga.'
    await open(() => ({ status: 'nova', orientacao: saved }), {
      tab: 'peca',
      routes: {
        [`POST ${BASE}/processos/12/orientacao`]: ({ body }: Asked) => {
          saved = String(body?.texto).trim()
          return true
        }
      }
    })
    const field = () => screen.getByPlaceholderText(/^Ex\.: pedir busca de endereço/)
    await waitFor(() => expect(field().props.value).toBe('Antiga.'))
    expect(button('Salvar orientação')).toBeDisabled()
    await fireEvent.changeText(field(), 'Nova. ')
    await press('Salvar orientação')
    await waitFor(() => expect(toasts()).toEqual(['success: Orientação salva.']))
    await refresh()
    await waitFor(() => expect(field().props.value).toBe('Nova.'))
    // Someone else changes it afterwards.
    saved = 'De outra pessoa.'
    await refresh()
    await waitFor(() => expect(field().props.value).toBe('De outra pessoa.'))
  })

  test('an adjustment needs a few letters, and leaves the field once it is in the queue', async () => {
    const ADJUST = `POST ${BASE}/processos/12/ajustar`
    let reply: unknown = {
      enfileirados: [],
      bloqueados: [{ numero: '1', por: 'Rafael' }],
      ignorados: []
    }
    await open(ready, { routes: { [ADJUST]: () => reply } })
    const field = await screen.findByLabelText('O que deve mudar na peça')
    await fireEvent.changeText(field, ' ab ')
    expect(button('Gerar nova versão')).toBeDisabled()
    await fireEvent.changeText(field, ' Incluir SERASAJUD ')
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Baixar os autos de novo antes' }))
    await press('Gerar nova versão')
    await waitFor(() => expect(toasts()).toEqual(['error: O processo está com Rafael.']))
    expect(field.props.value).toBe(' Incluir SERASAJUD ')
    reply = queued
    await press('Gerar nova versão')
    await waitFor(() => expect(toasts()).toContain('success: Nova versão na fila.'))
    expect(sent().at(-1)!.body).toEqual({
      adendo: 'Incluir SERASAJUD',
      recoletar: true,
      salvar_regra: false
    })
    expect(screen.getByLabelText('O que deve mudar na peça').props.value).toBe('')
  })

  test('what was being written is still there when the page opens again', async () => {
    await open(ready)
    await fireEvent.changeText(
      await screen.findByLabelText('O que deve mudar na peça'),
      'Retirar a multa'
    )
    await screen.unmount()
    await renderUi(<CaseScreen />)
    expect((await screen.findByLabelText('O que deve mudar na peça')).props.value).toBe(
      'Retirar a multa'
    )
    await screen.unmount()
    // And is gone for the next person who signs in.
    await open(ready)
    expect((await screen.findByLabelText('O que deve mudar na peça')).props.value).toBe('')
  })

  test('a rule without an answer is not sent again: it may have been created', async () => {
    const RULE = `POST ${BASE}/processos/12/regra`
    await open(
      { ...ready, resultado: { ...ready.resultado, regra_sugerida: 'Citar o art. 854.' } },
      {
        routes: {
          [RULE]: () => {
            throw new Dropped()
          }
        }
      }
    )
    await fireEvent.press(await screen.findByRole('button', { name: 'Regra sugerida pela IA' }))
    await press('Gerar nova regra')
    await waitFor(() => expect(toasts()[0]).toMatch(/A regra pode ter sido criada/))
    expect(sent()).toHaveLength(1)
  })

  test('downloading only the files warns before it takes a ready petition out of the way', async () => {
    await open(ready, { routes: { [PROCESS]: queued } })
    await screen.findByText('Peça pronta')
    const chooseFetchOnly = async () => {
      await waitFor(() => expect(button(/^Mais ações do processo/)).toBeEnabled())
      await press(/^Mais ações do processo/)
      await fireEvent.press(await screen.findByRole('button', { name: 'Só baixar os autos' }))
    }
    await chooseFetchOnly()
    expect(await screen.findByText('Só baixar os autos?')).toBeOnTheScreen()
    await press('Cancelar')
    await waitFor(() => expect(screen.queryByText('Só baixar os autos?')).toBeNull())
    expect(sent()).toEqual([])
    await chooseFetchOnly()
    await fireEvent.press(await screen.findByRole('button', { name: 'Só baixar os autos' }))
    await waitFor(() => expect(sent().map(({ body }) => body?.modo)).toEqual(['coletar']))
  })
})

describe('notices and what was sent to the court', () => {
  const uncertain = {
    id: 31,
    assinatura: 'atual',
    versao: 2,
    renuncia: false,
    estado: 'incerto',
    ciencia: true,
    recibo: null,
    mensagem: 'O envio pode ter sido concluído. Confira o movimento no Projudi.',
    atualizado_em: '2026-12-22T17:40:00Z',
    usuario_id: 7,
    usuario: 'Helena Duarte',
    urgente: true
  } satisfies FilingRecord
  const waiting = {
    ...ready,
    estado_protocolo: 'incerto',
    tem_protocolo_incerto: true,
    protocolos: [uncertain]
  } satisfies Partial<CaseDetail>
  const SETTLE = `POST ${BASE}/processos/12/protocolos/31/conferir`

  test('an uncertain filing opens on the notices, and who sent it says what happened', async () => {
    let refusals = 1
    await open(waiting, {
      routes: {
        [SETTLE]: () => {
          if (refusals--) throw new Refusal(400, 'Informe o número do protocolo.')
          return { ok: true }
        }
      }
    })
    expect(await screen.findByText(/O envio pode ter sido concluído/)).toBeVisible()
    expect(activeTab()).toBe('Intimações, 1')
    expect(
      screen.getByText(/A intimação foi aberta pelo sistema: o prazo está correndo\./)
    ).toBeVisible()
    expect(screen.getByText('Enviado com pedido de urgência')).toBeVisible()
    await press('Registrar o protocolo do Projudi')
    const field = await screen.findByLabelText('Número ou mensagem do tribunal')
    expect(button('Registrar')).toBeDisabled()
    await fireEvent.changeText(field, ' 12 ')
    await press('Registrar')
    // Refused: the reason and what was typed come back.
    expect(await screen.findByText('Informe o número do protocolo.')).toBeOnTheScreen()
    const again = screen.getByLabelText('Número ou mensagem do tribunal')
    expect(again.props.value).toBe('12')
    await fireEvent.changeText(again, '123456789')
    await press('Registrar')
    await waitFor(() => expect(toasts()).toEqual(['success: Conferência registrada.']))
    expect(sent().map(({ body }) => body)).toEqual([
      { confirmacao: '12' },
      { confirmacao: '123456789' }
    ])
  })

  test('saying that it was not done asks first, and is sent once', async () => {
    await open(waiting, { routes: { [SETTLE]: { ok: true } } })
    await screen.findByText(/O envio pode ter sido concluído/)
    await press('Conferi: o movimento não foi feito')
    expect(await screen.findByText('Liberar novo envio?')).toBeOnTheScreen()
    await press('Cancelar')
    await waitFor(() => expect(button('Conferi: o movimento não foi feito')).toBeEnabled())
    expect(sent()).toEqual([])
    await press('Conferi: o movimento não foi feito')
    await fireEvent.press(await screen.findByRole('button', { name: 'Liberar novo envio' }))
    await waitFor(() => expect(sent().map(({ body }) => body)).toEqual([{ sem_movimento: true }]))
  })

  test('only who sent it, or a manager, settles it', async () => {
    const other = { ...waiting, protocolos: [{ ...uncertain, usuario_id: 9 }] }
    const settle = { name: 'Registrar o protocolo do Projudi' }
    await open(other)
    await screen.findByText(/O envio pode ter sido concluído/)
    expect(screen.queryByRole('button', settle)).toBeNull()
    await screen.unmount()
    await open(other, { permissions: [...LAWYER, 'viajud:manage'] })
    expect(await screen.findByRole('button', settle)).toBeVisible()
  })

  test('with several notices, each one says whether its deadline can be waived', async () => {
    await open({
      ...ready,
      intimacoes: [notice(), notice(), notice(), notice()],
      renuncia_atos: [
        waiver({ estado: 'cumprido', recibo: '777' }),
        waiver({ chave: 'n2', pode: true }),
        waiver({ motivo: 'O processo saiu da lista.' }),
        waiver({ estado: 'enviando', mensagem: 'Confirmando a renúncia.' })
      ]
    })
    await screen.findByText('Peça pronta')
    await openTab('Intimações')
    expect(screen.getByText('Protocolo 777')).toBeVisible()
    expect(screen.getByText('O processo saiu da lista.')).toBeVisible()
    expect(screen.getByText('Confirmando a renúncia.')).toBeVisible()
    await press(/^Renunciar este prazo/)
    expect(router.navigate).toHaveBeenCalledWith({
      pathname: '/renuncia/projudi',
      params: { id: '12', chave: 'n2' }
    })
  })

  test('a deadline waits for what is running on the case', async () => {
    let done: (value: unknown) => void = () => undefined
    await open(
      {
        status: 'nova',
        intimacoes: [notice(), notice()],
        renuncia_atos: [waiver(), waiver({ chave: 'n2', pode: true })]
      },
      {
        tab: 'intimacoes',
        routes: {
          [`POST ${BASE}/processos/12/assumir`]: () => new Promise((resolve) => (done = resolve))
        }
      }
    )
    expect(await screen.findByRole('button', { name: /^Renunciar este prazo/ })).toBeEnabled()
    await press(/^Reservar para mim/)
    expect(button(/^Renunciar este prazo/)).toBeDisabled()
    await act(async () => done(null))
    await waitFor(() => expect(button(/^Renunciar este prazo/)).toBeEnabled())
  })

  test('choosing what to waive leads to the notices of this same page', async () => {
    await open({
      ...ready,
      status: 'sem_peca',
      arquivos: [],
      intimacoes: [notice(), notice()],
      renuncia_atos: [waiver({ chave: 'n1', pode: true }), waiver({ chave: 'n2', pode: true })]
    })
    await screen.findByText('Sem peça')
    expect(activeTab()).toBe('Análise')
    await press(/^Escolher na aba Intimações o prazo a renunciar/)
    expect(activeTab()).toBe('Intimações, 2')
    expect(router.navigate).not.toHaveBeenCalled()
  })
})

describe('the case files', () => {
  const file = (index: number, integra: boolean, fields = {}) => ({
    ref: `mov. ${index}.1`,
    rotulo: integra ? 'Decisão' : 'Procuração',
    data: '13/02/2026',
    motivo: integra ? 'decisão que defere a penhora' : 'texto em arquivo',
    sem_texto: false,
    ocr: null,
    integra,
    arquivo: `${index}.pdf`,
    ...fields
  })
  const coleta = {
    coletado_em: '2026-12-21T20:08:00Z',
    eventos: 12,
    origem: 'exportacao',
    paginas: 1,
    documentos: [
      ...Array.from({ length: 3 }, (_, index) => file(index + 1, true)),
      ...Array.from({ length: 9 }, (_, index) => file(index + 4, false, { sem_texto: index === 0 }))
    ],
    avisos: ['mov. 4.1: sem texto legível.']
  } satisfies CaseDetail['coleta']

  test('what the AI read comes first, and the rest opens at a touch', async () => {
    await open({ coleta }, { tab: 'autos' })
    expect(await screen.findByText('Lidos por inteiro pela IA')).toBeVisible()
    expect(screen.getAllByText(/Decisão/)).toHaveLength(3)
    expect(screen.queryByText(/Procuração/)).toBeNull()
    expect(screen.getByText(/12 documentos · 1 página · processo completo exportado/)).toBeVisible()
    expect(screen.getByText('mov. 4.1: sem texto legível.')).toBeVisible()
    await press('Demais documentos dos autos (9)')
    expect(screen.getByText('Sem texto legível')).toBeVisible()
    await fireEvent.press(screen.getByText(/mov\. 4\.1 · Procuração/))
    expect(router.navigate).toHaveBeenCalledWith(routes.file())
    expect(useOpenFile.getState().file).toEqual({
      name: 'mov. 4.1 · Procuração.pdf',
      path: `${BASE}/processos/12/documentos?nome=4.pdf`
    })
  })

  test('a search looks in both groups, without accents, and by why the AI read each one', async () => {
    await open({ coleta }, { tab: 'autos' })
    const search = await screen.findByLabelText('Buscar documento')
    await fireEvent.changeText(search, 'procuracao')
    expect(screen.queryByText('Lidos por inteiro pela IA')).toBeNull()
    expect(screen.getByText('Demais documentos dos autos (9)')).toBeVisible()
    expect(screen.getByText(/mov\. 4\.1 · Procuração/)).toBeVisible()
    await fireEvent.changeText(search, 'defere')
    expect(screen.getAllByText(/Decisão/)).toHaveLength(3)
    await fireEvent.changeText(search, 'xyz')
    expect(screen.getByText('Nenhum documento encontrado')).toBeVisible()
  })
})

test('the versions tell where each one came from and which was filed', async () => {
  await open(
    {
      ...ready,
      versoes: [
        {
          versao: 2,
          adendo: 'incluir SERASAJUD',
          criado_em: '2026-12-21T20:08:00Z',
          usuario: 'Helena Duarte',
          nome: 'Petição penhora',
          providencia: 'Requerer a penhora.',
          modelo: null,
          sem_peca: false,
          arquivos: [PETITION],
          protocolo: null
        },
        {
          versao: 1,
          adendo: null,
          criado_em: '2026-10-17T20:08:00Z',
          usuario: 'Rafael Moreira',
          nome: null,
          providencia: '',
          modelo: null,
          sem_peca: false,
          arquivos: [],
          protocolo: { recibo: '000123', em: '2026-10-18T22:08:00Z', sistema: 'Projudi' }
        }
      ]
    },
    { tab: 'peticoes' }
  )
  expect(await screen.findByText('v2 · atual')).toBeVisible()
  expect(screen.getByText('Ajuste: incluir SERASAJUD')).toBeVisible()
  expect(screen.getByText('Versão atual, não protocolada')).toBeVisible()
  expect(screen.getByText('Petição v1')).toBeVisible()
  expect(screen.getByText('Primeira versão')).toBeVisible()
  expect(screen.getByText('Protocolada no Projudi')).toBeVisible()
  // The year only shows when it is not this one.
  expect(screen.getByText(/^18\/10(\/2026)? às 19:08 · nº 000123$/)).toBeVisible()
  expect(screen.getByText('Sem arquivos')).toBeVisible()
  await press('Abrir · PDF')
  expect(router.navigate).toHaveBeenCalledWith(routes.file())
  expect(useOpenFile.getState().file).toEqual({
    name: 'Petição.pdf',
    path: `${BASE}/arquivos?caminho=a.pdf&ver=1`
  })
  expect(screen.getByRole('button', { name: 'Petições, 1' })).toBeSelected()
})
