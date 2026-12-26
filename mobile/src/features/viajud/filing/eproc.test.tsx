import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'
import { getDocumentAsync } from 'expo-document-picker'
import { useKeepAwake } from 'expo-keep-awake'
import { router } from 'expo-router'
import { AppState } from 'react-native'

import { routes } from '@/navigation/routes'
import { deleteFile } from '@/lib/files'
import { useLock } from '@/session/lock'
import * as live from '../live'
import {
  button,
  choose,
  confirm,
  later,
  openApp,
  openReview,
  pause,
  press,
  readReview,
  times,
  toasts
} from '../../../../testes/court'
import { signInAs } from '../../../../testes/render'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }))
jest.mock('@/lib/files', () => ({
  readBytes: async (uri: string) => {
    if (uri === 'copia-Apagado.pdf') throw new Error('No such file')
    return new TextEncoder().encode(`%PDF- ${uri}`)
  },
  deleteFile: jest.fn()
}))

const BASE = '/api/v1/viajud'
const PREVIEW = `POST ${BASE}/protocolos/eproc/previa`
const options = (id: number) => `POST ${BASE}/processos/${id}/eproc/opcoes`
const order = (id: number) => `POST ${BASE}/processos/${id}/eproc/protocolar`
const NUMBERS = { 3: '5003-3', 4: '5004-4', 5: '5005-5' } as Record<number, string>
const HASH = 'a'.repeat(64)
const DEADLINE = {
  seq: 12,
  ato: 'Intimação',
  data: '12/11/2026 16:14:15',
  fim: '05/12/2026 23:59:59',
  pendente: false
}

const item = (id: number, values = {}) => ({
  id,
  numero: NUMBERS[id],
  versao: 2,
  assinatura: `sig${id}`,
  evento: 'PETIÇÃO',
  gerados: [{ nome: 'Petição.pdf', caminho: 'x/Petição.pdf', sha256: HASH, tipo: 'PETIÇÃO' }],
  prazos: [DEADLINE],
  providencia: 'Apresentar réplica.',
  abrir: false,
  ja_protocolada: '',
  previstos: [],
  ...values
})
const answer = {
  eventos: ['PETIÇÃO', 'CONTESTAÇÃO'],
  prazos: [12],
  tipos: ['PETIÇÃO', 'CONTESTAÇÃO', 'OUTROS'],
  sigilos: ['Sem Sigilo (Nível 0)', 'Segredo de Justiça (Nível 1)'],
  pendentes: [],
  obrigatorio: true,
  tipo_peca: 'PETIÇÃO',
  tipo_exigido: ''
}

let asked: Asked[]
const refresh = jest.spyOn(live, 'refreshViajud')

async function open(items: object[], routesOf: Record<string, unknown> = {}) {
  refresh.mockReset()
  asked = serve({
    [PREVIEW]: {
      itens: items,
      eventos: ['PETIÇÃO', 'CONTESTAÇÃO', 'RÉPLICA'],
      tipos: ['PETIÇÃO', 'OUTROS'],
      sigilos: ['Padrão do eproc', 'Sem Sigilo (Nível 0)']
    },
    ...Object.fromEntries(
      [3, 4, 5].flatMap((id) => [
        [options(id), answer],
        [order(id), { ok: true, id: 1 }]
      ])
    ),
    ...routesOf
  })
  await openApp()
  await openReview(routes.fileEproc(items.map((one) => (one as { id: number }).id)))
  await screen.findByText(/^Ao peticionar/)
}

/** eproc answered about every case. */
const answered = () =>
  waitFor(() => expect(screen.queryByText(/^Consultando os prazos/)).toBeNull())

const orders = () => asked.filter(({ what }) => what.endsWith('/eproc/protocolar'))
/** The order inside a multipart body. */
const pedido = ({ form }: Asked) => JSON.parse(/name="pedido"\r\n\r\n(.*)\r\n/.exec(form!)![1]!)
const attached = ({ form }: Asked) =>
  [...form!.matchAll(/name="anexos"; filename="([^"]*)"/g)].map(([, name]) => name)

const pick = (...names: string[]) =>
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({
    canceled: false,
    assets: names.map((name) => ({ name, size: 10, uri: `copia-${name}`, lastModified: 0 }))
  })

const FILE = 'Peticionar no eproc'

// Whatever a test does, a case is filed once.
afterEach(() => {
  const ids = orders().map(({ what }) => what)
  expect(new Set(ids).size).toBe(ids.length)
})

test('asks eproc about one case at a time, and waits for all before it can be sent', async () => {
  const first = later()
  await open([item(3), item(4)], { [options(3)]: () => first.promise })
  await act(async () => jest.advanceTimersByTime(60_000))
  // An iPhone that locks itself would drop the question.
  expect(jest.mocked(useKeepAwake)).toHaveBeenCalled()
  expect(times(asked, options(3))).toBe(1)
  expect(times(asked, options(4))).toBe(0)
  expect(asked.at(-1)!.body).toEqual({ versao: 2, assinatura: 'sig3', evento: 'PETIÇÃO' })
  await readReview()
  expect(button('Peticionar em 2 processos')).toBeDisabled()
  expect(screen.getByText('Aguardando o eproc…')).toBeVisible()

  await first.answer(answer)
  await answered()
  expect(times(asked, options(4))).toBe(1)
  await pause()
  expect(button('Peticionar em 2 processos')).toBeEnabled()
})

test('sends exactly what was reviewed, with the only deadline ticked', async () => {
  await open([item(3)])
  await answered()
  expect(
    screen.getByRole('checkbox', {
      name: 'Evento 12 · Intimação · envio 12/11/2026 16:14:15 · término 05/12/2026 23:59:59'
    })
  ).toBeChecked()
  expect(screen.getByText('1 PDF para envio · 1 prazo marcado')).toBeVisible()
  await readReview()
  await confirm(FILE)
  expect(orders()).toHaveLength(1)
  expect(pedido(orders()[0]!)).toEqual({
    confirmar: true,
    assinatura: 'sig3',
    versao: 2,
    evento: 'PETIÇÃO',
    prazos: [12],
    substituir: [],
    gerados: [
      {
        nome: 'Petição.pdf',
        tipo: 'PETIÇÃO',
        sigilo: 'Padrão do eproc',
        observacao: '',
        sha256: HASH
      }
    ],
    anexos: [],
    conferencia_anexos: null
  })
  expect(attached(orders()[0]!)).toEqual([])
  expect(toasts()).toEqual(['success: 1 processo na fila de protocolo do eproc.'])
  expect(screen.queryByTestId('conferencia')).toBeNull()
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('carries the PDFs of the phone inside the order, in order and with their own names', async () => {
  await open([item(3, { previstos: ['Comprovante'] })])
  await answered()
  pick('Comprovac\u0327a\u0303o de pagamento.pdf', 'Procuração.pdf')
  await press('Adicionar outros documentos em PDF a 5003-3')
  const [first, second] = await screen.findAllByLabelText('Descrição do documento')
  await fireEvent.changeText(first!, ' Comprovante de pagamento ')
  await fireEvent.changeText(second!, 'Procuração')
  await choose('Sigilo', 'Segredo de Justiça (Nível 1)', 1)
  await choose('Como esses documentos serão apresentados?', 'Estão nos PDFs anexos selecionados')
  await readReview()
  await confirm(FILE)
  const [sent] = orders()
  expect(pedido(sent!)).toMatchObject({
    anexos: [
      {
        nome: 'Comprovação de pagamento.pdf',
        tipo: 'OUTROS',
        sigilo: 'Segredo de Justiça (Nível 1)',
        observacao: 'Comprovante de pagamento'
      },
      {
        nome: 'Procuração.pdf',
        tipo: 'OUTROS',
        sigilo: 'Padrão do eproc',
        observacao: 'Procuração'
      }
    ],
    conferencia_anexos: 'incluidos'
  })
  expect(attached(sent!)).toEqual(['Comprovação de pagamento.pdf', 'Procuração.pdf'])
  // The order comes before its files.
  expect(sent!.form!.indexOf('name="pedido"')).toBeLessThan(sent!.form!.indexOf('name="anexos"'))
})

test('a PDF chosen while eproc is being asked is still there when it answers, also about another event', async () => {
  jest.mocked(deleteFile).mockClear()
  const answers = [later(), later()]
  await open([item(3)], {
    [options(3)]: () => answers[times(asked, options(3)) - 1]!.promise
  })
  pick('Procuração.pdf')
  await press('Adicionar outros documentos em PDF a 5003-3')
  const description = await screen.findByLabelText('Descrição do documento')
  await answers[0]!.answer(answer)
  await answered()
  // The same field, with the person's finger in it: it was not drawn again.
  expect(screen.getByLabelText('Descrição do documento')).toBe(description)

  await choose('Evento a ser lançado', 'CONTESTAÇÃO')
  await act(async () => jest.advanceTimersByTime(1000))
  await answers[1]!.answer(answer)
  await answered()
  expect(deleteFile).not.toHaveBeenCalled()

  await fireEvent.changeText(screen.getByLabelText('Descrição do documento'), 'Procuração')
  await readReview()
  await confirm(FILE)
  expect(attached(orders()[0]!)).toEqual(['Procuração.pdf'])
  expect(toasts()).toEqual(['success: 1 processo na fila de protocolo do eproc.'])
})

test('with several deadlines none comes ticked, and the event that needs one waits for it', async () => {
  const second = { ...DEADLINE, seq: 15 }
  await open([item(3, { prazos: [DEADLINE, second] })], {
    [options(3)]: { ...answer, prazos: [12, 15] }
  })
  await answered()
  for (const box of screen.getAllByRole('checkbox', { name: /^Evento/ })) {
    expect(box).not.toBeChecked()
  }
  await readReview()
  await confirm(FILE)
  expect(screen.getByText('Selecione o prazo a encerrar neste processo.')).toBeVisible()
  expect(orders()).toEqual([])
  await fireEvent.press(screen.getByRole('checkbox', { name: /^Evento 15/ }))
  expect(screen.queryByText('Selecione o prazo a encerrar neste processo.')).toBeNull()
  await confirm(FILE)
  expect(pedido(orders()[0]!).prazos).toEqual([15])
})

test('an answer about an event changed meanwhile is dropped', async () => {
  const slow = later()
  const answers = [
    slow.promise,
    { ...answer, tipo_peca: 'CONTESTAÇÃO', tipo_exigido: 'CONTESTAÇÃO' }
  ]
  await open([item(3)], { [options(3)]: () => answers.shift() })
  await choose('Evento a ser lançado', 'CONTESTAÇÃO')
  await answered()
  expect(asked.filter(({ what }) => what === options(3)).map(({ body }) => body!.evento)).toEqual([
    'PETIÇÃO',
    'CONTESTAÇÃO'
  ])
  await slow.answer({ ...answer, eventos: ['PETIÇÃO'] })
  await readReview()
  await confirm(FILE)
  expect(pedido(orders()[0]!)).toMatchObject({
    evento: 'CONTESTAÇÃO',
    gerados: [{ tipo: 'CONTESTAÇÃO' }]
  })
})

test('a case whose event was changed before its turn is not asked twice', async () => {
  const first = later()
  await open([item(3), item(4)], { [options(3)]: () => first.promise })
  await choose('Evento a ser lançado', 'CONTESTAÇÃO', 1)
  await first.answer(answer)
  await answered()
  expect(asked.filter(({ what }) => what === options(4)).map(({ body }) => body!.evento)).toEqual([
    'CONTESTAÇÃO'
  ])
})

test('what eproc answers while the file picker is open is not lost', async () => {
  const slow = later()
  await open([item(3, { evento: 'CONTESTAÇÃO' })], { [options(3)]: () => slow.promise })
  const picker = later<Awaited<ReturnType<typeof getDocumentAsync>>>()
  jest.mocked(getDocumentAsync).mockReturnValueOnce(picker.promise)
  const { onClick } = button('Adicionar outros documentos em PDF a 5003-3').props
  await act(async () => void onClick({}))
  await slow.answer({ ...answer, tipo_peca: 'CONTESTAÇÃO', tipo_exigido: 'CONTESTAÇÃO' })
  await picker.answer({
    canceled: false,
    assets: [{ name: 'Recibo.pdf', size: 1, uri: 'copia', lastModified: 0 }]
  })
  await fireEvent.changeText(screen.getByLabelText('Descrição do documento'), 'Recibo')
  await readReview()
  await confirm(FILE)
  expect(pedido(orders()[0]!)).toMatchObject({
    gerados: [{ tipo: 'CONTESTAÇÃO' }],
    anexos: [{ nome: 'Recibo.pdf', tipo: 'OUTROS' }],
    prazos: [12]
  })
})

test('a question that failed is asked again when the person wants', async () => {
  let fails = true
  await open([item(3)], {
    [options(3)]: () => {
      if (fails) throw new Refusal(409, 'Confira o acesso ao eproc em Configurações.')
      return answer
    }
  })
  expect(await screen.findByText('Confira o acesso ao eproc em Configurações.')).toBeVisible()
  await readReview()
  expect(button(FILE)).toBeDisabled()
  expect(screen.getByText('Veja o que falta nos processos acima.')).toBeVisible()
  fails = false
  await press('Consultar novamente')
  await answered()
  await pause()
  expect(button(FILE)).toBeEnabled()
})

test('an event eproc does not offer has to be chosen again', async () => {
  await open([item(3, { evento: 'RÉPLICA' })])
  expect(
    await screen.findByText('Escolha um dos eventos oferecidos pelo eproc neste processo.')
  ).toBeVisible()
  await readReview()
  expect(button(FILE)).toBeDisabled()
})

test('with something missing in one case, nothing is sent for any', async () => {
  const old = { id: '9', nome: 'v1.pdf', sha256: HASH, versao: 1 }
  await open([item(3), item(4)], { [options(4)]: { ...answer, pendentes: [old] } })
  await answered()
  await readReview()
  await confirm('Peticionar em 2 processos')
  expect(screen.getByText('Confirme a substituição do PDF da versão anterior.')).toBeVisible()
  expect(toasts()).toEqual(['error: Falta algo antes de peticionar. Veja os avisos em vermelho.'])
  expect(orders()).toEqual([])

  await fireEvent.press(
    screen.getByRole('checkbox', {
      name: 'Substituir o PDF da versão 1 (v1.pdf) pela versão 2 ao peticionar.'
    })
  )
  await confirm('Peticionar em 2 processos')
  expect(orders().map((one) => pedido(one).substituir)).toEqual([[], [old]])
})

test('files one case after another, in order, and a refusal of one does not hold the others', async () => {
  const first = later()
  await open([item(3), item(4), item(5)], {
    [order(3)]: () => first.promise,
    [order(4)]: () => {
      throw new Refusal(409, 'Outro usuário está trabalhando neste processo.')
    }
  })
  await answered()
  await readReview()
  const { onClick } = button('Peticionar em 3 processos').props
  await act(async () => void onClick({}))
  expect(orders().map(({ what }) => what)).toEqual([order(3)])
  expect(screen.getByText('Enviando 1 de 3… Aguarde nesta tela.')).toBeVisible()
  expect(button('Fechar')).toBeDisabled()

  await first.answer({ ok: true, id: 1 })
  expect(orders().map(({ what }) => what)).toEqual([order(3), order(4), order(5)])
  expect(screen.getByText('2 processos na fila de protocolo do eproc.')).toBeVisible()
  expect(screen.getByText('Fora do envio (1)')).toBeVisible()
  expect(screen.getByText('5004-4')).toBeVisible()
  expect(screen.getByText('Outro usuário está trabalhando neste processo.')).toBeVisible()
  expect(screen.queryByRole('button', { name: /^Peticionar/ })).toBeNull()
})

/** Each one leaves nobody watching the rest of the batch leave. */
const absences: [string, () => void][] = [
  ['the screen is taken away', () => signInAs(['viajud:read'])],
  ['someone else signs in', () => signInAs(['viajud:read', 'viajud:file'], { id: 8 })],
  ['the app is locked', () => useLock.setState({ locked: true })],
  [
    'the app was left, even for a moment',
    () => {
      const listeners = jest.mocked(AppState.addEventListener).mock.calls
      for (const state of ['background', 'active'] as const)
        listeners.forEach(([, listener]) => listener(state as never))
    }
  ]
]
test.each(absences)('when %s, the cases still to go wait for a new review', async (_, leave) => {
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: () => undefined })
  const first = later()
  await open([item(3), item(4), item(5)], { [order(3)]: () => first.promise })
  await answered()
  await readReview()
  await confirm('Peticionar em 3 processos')
  await act(async () => leave())
  await first.answer({ ok: true, id: 1 })
  await act(async () => useLock.setState({ locked: false }))
  expect(orders().map(({ what }) => what)).toEqual([order(3)])
  const told = screen.queryByText('Fora do envio (2)')
  if (told) {
    expect(screen.getAllByText(/^Não foi enviado: o envio parou/)).toHaveLength(2)
    expect(button('Abrir nova conferência')).toBeEnabled()
  } else {
    expect(toasts()).toEqual([
      'success: 1 processo na fila de protocolo do eproc. Confira os processos que ficaram fora do envio.'
    ])
  }
  jest.restoreAllMocks()
})

test('the screen stays on only while something is asked of the court', async () => {
  const awake = jest.mocked(useKeepAwake)
  await open([item(3)])
  await answered()
  awake.mockClear()
  await readReview()
  expect(awake).not.toHaveBeenCalled()
  const sending = later()
  asked = serve({ [order(3)]: () => sending.promise })
  await confirm(FILE)
  expect(awake).toHaveBeenCalled()
  await sending.answer({ ok: true, id: 1 })
})

test('the last button waits for a list to leave, so a second touch on an option does not send', async () => {
  await open([item(3)])
  await answered()
  await readReview()
  await pause()
  expect(button(FILE)).toBeEnabled()
  // The event already chosen: nothing changes, and the list closes over the button.
  await choose('Evento a ser lançado', 'PETIÇÃO')
  expect(button(FILE)).toBeDisabled()
  await pause()
  expect(button(FILE)).toBeEnabled()
})

test('PDFs that together are more than the server takes are refused when they are added', async () => {
  await open([item(3)])
  await answered()
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({
    canceled: false,
    assets: ['Laudo.pdf', 'Fotos.pdf'].map((name) => ({
      name,
      size: 60 * 1024 * 1024,
      uri: `copia-${name}`,
      lastModified: 0
    }))
  })
  await press('Adicionar outros documentos em PDF a 5003-3')
  expect(await screen.findByText('Laudo.pdf')).toBeVisible()
  expect(screen.queryByText('Fotos.pdf')).toBeNull()
  expect(toasts()).toEqual([expect.stringMatching(/^error: Fotos\.pdf não coube/)])
})

test('with several cases in doubt, checking one goes back to the others', async () => {
  const lose = () => {
    throw new Dropped()
  }
  await open([item(3), item(4)], { [order(3)]: lose, [order(4)]: lose })
  await answered()
  await readReview()
  await confirm('Peticionar em 2 processos')
  await fireEvent.press(screen.getAllByRole('button', { name: 'Conferir protocolo' })[0]!)
  expect(screen).toHavePathnameWithParams('/conferencia/3?aba=intimacoes')
  await act(async () => router.back())
  expect(screen.getByText('5003-3')).toBeOnTheScreen()
  expect(screen.getByText('5004-4')).toBeOnTheScreen()
})

test('the one case without an answer is told apart from the refused ones', async () => {
  await open([item(3), item(4), item(5)], {
    [order(3)]: () => {
      throw new Refusal(409, 'As intimações mudaram desde a geração da peça.')
    },
    [order(4)]: () => {
      throw new Dropped()
    },
    [`GET ${BASE}/processos/4`]: {
      id: 4,
      sistema: 'eproc',
      numero: '5004-4',
      status: 'concluido',
      estado_protocolo: 'incerto',
      mensagem_protocolo: 'O eproc pode ter recebido a petição.',
      protocolos: [
        {
          id: 1,
          estado: 'incerto',
          renuncia: false,
          mensagem: 'O eproc pode ter recebido a petição.',
          atualizado_em: '2099-01-01T00:00:00Z',
          usuario: 'Helena Duarte'
        }
      ],
      renuncia_atos: [],
      renuncias: []
    }
  })
  await answered()
  await readReview()
  await confirm('Peticionar em 3 processos')
  expect(screen.getByText('1 processo na fila de protocolo do eproc.')).toBeVisible()
  expect(screen.getByText('O resultado deste pedido não é conhecido.')).toBeVisible()
  expect(await screen.findByText('O eproc pode ter recebido a petição.')).toBeVisible()
  expect(screen.getByText('Fora do envio (1)')).toBeVisible()
  expect(screen.getByText('As intimações mudaram desde a geração da peça.')).toBeVisible()
  // With one in doubt no new review is offered from here.
  expect(screen.queryByRole('button', { name: 'Abrir nova conferência' })).toBeNull()
  await press('Conferir protocolo')
  expect(screen).toHavePathnameWithParams('/processo/4?aba=intimacoes')
  expect(orders()).toHaveLength(3)
})

test('when none is known to be in the queue, it does not say that there are none', async () => {
  await open([item(3)], {
    [order(3)]: () => {
      throw new Dropped()
    }
  })
  await answered()
  await readReview()
  await confirm(FILE)
  expect(screen.getByText('O resultado deste pedido não é conhecido.')).toBeVisible()
  expect(screen.queryByText(/na fila de protocolo/)).toBeNull()
})

test('a session that is over at the moment of sending says that the petition did not go', async () => {
  await open([item(3)], {
    [order(3)]: () => {
      throw new Refusal(401, 'Sessão inválida ou expirada')
    }
  })
  await answered()
  await readReview()
  await confirm(FILE)
  expect(toasts()).toEqual([
    'error: Sessão inválida ou expirada Confira a situação dos processos antes de tentar novamente.'
  ])
})

test('a doubt that comes after the session ended stays with who made the order', async () => {
  const first = later()
  await open([item(3)], { [order(3)]: () => first.promise })
  await answered()
  await readReview()
  await confirm(FILE)
  const { userId } = JSON.parse((await AsyncStorage.getItem('vjud.pedido'))!)
  await act(async () => signInAs(['viajud:read'], { id: userId + 1 }))
  await first.fail(new Dropped())
  expect(toasts()).toEqual([
    expect.stringMatching(/^error: O resultado deste pedido não é conhecido/)
  ])
  expect(JSON.parse((await AsyncStorage.getItem('vjud.pedido'))!)).toMatchObject({
    ids: [3],
    userId
  })
})

test('a PDF the phone can no longer read keeps only its case from going, and nothing is in doubt', async () => {
  await open([item(3), item(4)])
  await answered()
  pick('Apagado.pdf')
  await press('Adicionar outros documentos em PDF a 5003-3')
  await fireEvent.changeText(await screen.findByLabelText('Descrição do documento'), 'Recibo')
  await readReview()
  await confirm('Peticionar em 2 processos')
  expect(orders().map(({ what }) => what)).toEqual([order(4)])
  expect(screen.getByText('Fora do envio (1)')).toBeVisible()
  expect(
    screen.getByText('Não foi possível ler o arquivo escolhido. Nada foi enviado.')
  ).toBeVisible()
  expect(screen.queryByText('O resultado deste pedido não é conhecido.')).toBeNull()
  expect(button('Abrir nova conferência')).toBeEnabled()
})

test('a case left out of the order is not sent, nor holds the others', async () => {
  await open([item(3), item(4)], {
    [options(4)]: () => {
      throw new Refusal(409, 'O eproc não retornou as opções deste processo.')
    }
  })
  await answered()
  await readReview()
  expect(button('Peticionar em 2 processos')).toBeDisabled()
  await fireEvent.press(
    screen.getAllByRole('checkbox', { name: 'Incluir este processo no envio' })[1]!
  )
  await confirm(FILE)
  expect(orders().map(({ what }) => what)).toEqual([order(3)])
})

test('cases that cannot go now are listed with the reason, and never asked about', async () => {
  await open([
    item(3),
    { id: 4, numero: '5004-4', motivo: 'Outro usuário está trabalhando neste processo.' }
  ])
  await answered()
  expect(screen.getByText('Fora do envio (1)')).toBeVisible()
  expect(times(asked, options(4))).toBe(0)
  await readReview()
  await confirm(FILE)
  expect(orders().map(({ what }) => what)).toEqual([order(3)])
})

test('tells that the deadline will start running when the notice was not opened yet', async () => {
  await open([item(3, { abrir: true, prazos: [{ ...DEADLINE, pendente: true }] })])
  expect(screen.getByText(/o prazo passa a correr/)).toBeVisible()
  expect(screen.getByText(/a abertura dos prazos das intimações pendentes/)).toBeVisible()
  await answered()
  expect(screen.getByRole('checkbox', { name: /prazo a abrir$/ })).toBeChecked()
})

test('tells that there is a petition already, and files one more', async () => {
  await open([item(3, { ja_protocolada: 'Evento 9' }), item(4)])
  expect(
    screen.getByText(
      'Já existe uma petição protocolada para esta intimação (Evento 9). Esta será mais uma.'
    )
  ).toBeVisible()
  await answered()
  await readReview()
  await confirm('Peticionar em 2 processos')
  expect(orders().map(({ what }) => what)).toEqual([order(3), order(4)])
})

test('refuses a second PDF of the same name, and one more when the event takes no OUTROS', async () => {
  await open([item(3)], { [options(3)]: { ...answer, tipos: ['PETIÇÃO'] } })
  await answered()
  pick('PETIÇÃO.pdf', 'Recibo.pdf', 'recibo.PDF')
  await press('Adicionar outros documentos em PDF a 5003-3')
  expect(toasts()).toEqual([
    'error: Já existe um PDF com o nome PETIÇÃO.pdf neste processo.',
    'error: Já existe um PDF com o nome recibo.PDF neste processo.'
  ])
  expect(screen.getByText('OUTROS (indisponível neste evento)')).toBeVisible()
  await readReview()
  await confirm(FILE)
  expect(screen.getByText('Selecione o tipo de cada documento.')).toBeVisible()
  expect(orders()).toEqual([])
  await press('Remover Recibo.pdf')
  await confirm(FILE)
  expect(attached(orders()[0]!)).toEqual([])
})
