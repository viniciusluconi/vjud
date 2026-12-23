import { act, fireEvent, screen, within } from '@testing-library/react-native'
import { getDocumentAsync } from 'expo-document-picker'

import { deleteFile } from '@/lib/files'
import { routes } from '@/navigation/routes'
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
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('@/lib/files', () => ({
  readBytes: async (uri: string) => new TextEncoder().encode(`%PDF- ${uri}`),
  deleteFile: jest.fn()
}))

const BASE = '/api/v1/viajud'
const PREVIEW = `POST ${BASE}/protocolos/projudi/previa`
const CATALOG = `POST ${BASE}/protocolos/projudi/catalogo`
const ORDER = `POST ${BASE}/protocolos/projudi`
const UPLOAD = `POST ${BASE}/processos/1/protocolo/anexos`
const NUMBERS = { 1: '0001-1', 2: '0002-2', 3: '0003-3' } as Record<number, string>

const certificate = {
  titular: 'ESCRITORIO EXEMPLO:00',
  validade: '2027-07-24T10:00:00Z',
  digital: 'd1'
}
const item = (id: number) => ({
  id,
  numero: NUMBERS[id],
  versao: 2,
  assinatura: `sig${id}`,
  intimacoes: 1,
  arquivos: [{ nome: `Petição ${id}.pdf`, caminho: `x/Petição ${id}.pdf` }]
})
const catalog = (id: number, values = {}) => ({
  tipos: { '20': 'PETIÇÃO - ALVARÁ', '13161:2': 'PETIÇÃO - MANIFESTAÇÃO' },
  sugestao: '20',
  token: `cat${id}`,
  assinatura: `sig${id}`,
  versao: 2,
  ...values
})
const accepted = ({ body }: Asked) => ({
  enfileirados: (body!.itens as { id: number }[]).map(({ id }) => id),
  recusados: []
})

let asked: Asked[]
const refresh = jest.spyOn(live, 'refreshViajud')

async function open(ids: number[], routesOf: Record<string, unknown> = {}) {
  refresh.mockReset()
  jest.mocked(deleteFile).mockClear()
  asked = serve({
    [PREVIEW]: ({ body }: Asked) => ({
      itens: (body!.ids as number[]).map(item),
      certificado: certificate
    }),
    [CATALOG]: ({ body }: Asked) => catalog(body!.id as number),
    [ORDER]: accepted,
    ...routesOf
  })
  await openApp()
  await openReview(routes.fileProjudi(ids))
}

const pick = (...files: { name: string; size?: number }[]) =>
  jest.mocked(getDocumentAsync).mockResolvedValueOnce({
    canceled: false,
    assets: files.map(({ name, size = 10 }) => ({
      name,
      size,
      uri: `copia-${name}`,
      lastModified: 0
    }))
  })

const send = (count: number) =>
  `Assinar e protocolar ${count} ${count === 1 ? 'processo' : 'processos'}`

afterEach(() => expect(times(asked, ORDER)).toBeLessThanOrEqual(1))

test('reads the catalogue at the court of one case at a time, in their order', async () => {
  const first = later()
  const catalogs = jest.fn(({ body }: Asked) => (body!.id === 1 ? first.promise : catalog(2)))
  await open([1, 2], { [CATALOG]: catalogs })
  expect(asked[0]!.body).toEqual({ ids: [1, 2] })
  expect(await screen.findByText('Consultando os movimentos do Projudi para 0001-1…')).toBeVisible()
  await act(async () => jest.advanceTimersByTime(60_000))
  expect(times(asked, CATALOG)).toBe(1)

  await first.answer(catalog(1))
  expect(await screen.findByText('Peças para protocolo (2)')).toBeVisible()
  expect(asked.filter(({ what }) => what === CATALOG).map(({ body }) => body)).toEqual([
    { id: 1 },
    { id: 2 }
  ])
})

test('closing while the court is read asks nothing more of it', async () => {
  const first = later()
  await open([1, 2], { [CATALOG]: () => first.promise })
  await press('Fechar')
  await first.answer(catalog(1))
  await act(async () => jest.advanceTimersByTime(60_000))
  expect(times(asked, CATALOG)).toBe(1)
})

test('starts with the suggested movement and no urgency, and files exactly that', async () => {
  await open([1])
  expect(await screen.findByText('ESCRITORIO EXEMPLO:00')).toBeVisible()
  expect(screen.getByText(/válido até 24\/07\/2027/)).toBeVisible()
  expect(screen.getByText('Sugestão da IA pré-selecionada. Confira antes de enviar.')).toBeVisible()
  expect(screen.getByRole('checkbox', { name: 'Pedido de urgência?' })).not.toBeChecked()
  expect(screen.getByText(/A consulta não registra ciência\.$/)).toBeVisible()
  await readReview()
  await confirm(send(1))
  expect(asked.at(-1)).toMatchObject({
    what: ORDER,
    body: {
      itens: [
        {
          id: 1,
          versao: 2,
          assinatura: 'sig1',
          tipo: '20',
          catalogo_token: 'cat1',
          urgente: false,
          anexos: []
        }
      ],
      digital: 'd1'
    }
  })
  expect(toasts()).toEqual(['success: 1 processo na fila de protocolo.'])
  expect(screen.getByText('Lista')).toBeVisible()
  expect(screen.queryByTestId('conferencia')).toBeNull()
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('sends every case in one order, with the PDFs the person added and how they described them', async () => {
  let uploads = 0
  await open([1, 2], {
    [UPLOAD]: () => ({ token: `tok${++uploads}`, nome: 'x', bytes: 10 })
  })
  await screen.findByText('Peças para protocolo (2)')
  const [urgent] = screen.getAllByRole('checkbox', { name: 'Pedido de urgência?' })
  await fireEvent.press(urgent!)
  await choose('Tipo de movimento', 'PETIÇÃO - MANIFESTAÇÃO')

  // iOS may write the accents apart, and a quote would break the request.
  pick({ name: 'Comprovac\u0327a\u0303o "final".pdf' }, { name: 'Contrato.PDF' })
  await press('Adicionar outros documentos em PDF a 0001-1')
  expect(await screen.findByText('Comprovação final.pdf')).toBeVisible()
  const sent = asked.filter(({ what }) => what === UPLOAD).map(({ form }) => form)
  expect(sent[0]).toContain('name="arquivo"; filename="Comprovação final.pdf"')
  expect(sent[1]).toContain('name="arquivo"; filename="Contrato.PDF"')

  await readReview()
  expect(button(send(2))).toBeDisabled()
  const [first, second] = screen.getAllByLabelText('Descrição do documento')
  await fireEvent.changeText(first!, '  Comprovante de pagamento ')
  await fireEvent.changeText(second!, 'ab')
  expect(button(send(2))).toBeDisabled()
  await fireEvent.changeText(second!, 'Contrato')
  await confirm(send(2))
  expect(asked.at(-1)!.body).toEqual({
    itens: [
      {
        id: 1,
        versao: 2,
        assinatura: 'sig1',
        tipo: '13161:2',
        catalogo_token: 'cat1',
        urgente: true,
        anexos: [
          { token: 'tok1', descricao: 'Comprovante de pagamento' },
          { token: 'tok2', descricao: 'Contrato' }
        ]
      },
      {
        id: 2,
        versao: 2,
        assinatura: 'sig2',
        tipo: '20',
        catalogo_token: 'cat2',
        urgente: false,
        anexos: []
      }
    ],
    digital: 'd1'
  })
})

test('an unread notice is told on its case and in what is authorised', async () => {
  await open([1, 2], {
    [CATALOG]: ({ body }: Asked) =>
      catalog(body!.id as number, body!.id === 2 ? { token: '', sem_ciencia: true } : {})
  })
  expect(
    await screen.findByText(
      'Intimação ainda sem ciência: o envio registra a ciência no Projudi ao cumprir o prazo.'
    )
  ).toBeVisible()
  expect(
    screen.getByText(/o envio abre a intimação no Projudi e registra a ciência\.$/)
  ).toBeVisible()
  await readReview()
  await confirm(send(2))
  expect((asked.at(-1)!.body!.itens as { catalogo_token: string }[])[1]!.catalogo_token).toBe('')
})

test('without a suggestion of the catalogue, the person chooses before sending', async () => {
  await open([1], { [CATALOG]: catalog(1, { sugestao: 'alvara' }) })
  expect(
    await screen.findByText('Sem sugestão da IA. Escolha o movimento no catálogo do Projudi.')
  ).toBeVisible()
  await readReview()
  expect(button(send(1))).toBeDisabled()
  expect(screen.getByText('Escolha o movimento e descreva os documentos incluídos.')).toBeVisible()
  await choose('Tipo de movimento', 'PETIÇÃO - ALVARÁ')
  await pause()
  expect(button(send(1))).toBeEnabled()
})

test('leaves out, with the reason, what cannot be filed, changed or could not be read', async () => {
  await open([1, 2, 3, 4], {
    [PREVIEW]: {
      itens: [
        { id: 4, numero: null, motivo: 'Processo não encontrado.' },
        item(1),
        item(2),
        item(3)
      ],
      certificado: certificate
    },
    [CATALOG]: ({ body }: Asked) => {
      if (body!.id === 1) throw new Refusal(409, 'O Projudi não apresentou opções.')
      return catalog(body!.id as number, body!.id === 2 ? { versao: 3 } : {})
    }
  })
  expect(await screen.findByText('Fora do envio (3)')).toBeVisible()
  expect(screen.getByText('#4')).toBeVisible()
  expect(screen.getByText('Processo não encontrado.')).toBeVisible()
  expect(screen.getByText('O Projudi não apresentou opções.')).toBeVisible()
  expect(screen.getByText('A versão mudou. Reabra a confirmação.')).toBeVisible()
  expect(screen.getByText('Peças para protocolo (1)')).toBeVisible()
  await readReview()
  await confirm(send(1))
  expect((asked.at(-1)!.body!.itens as { id: number }[]).map(({ id }) => id)).toEqual([3])
})

test('with no case left there is nothing to send', async () => {
  await open([1], {
    [PREVIEW]: {
      itens: [
        { id: 1, numero: '0001-1', motivo: 'Outro usuário está trabalhando neste processo.' }
      ],
      certificado: certificate
    }
  })
  expect(await screen.findByText('Outro usuário está trabalhando neste processo.')).toBeVisible()
  expect(screen.queryByRole('button', { name: /Assinar e protocolar \d/ })).toBeNull()
  expect(times(asked, CATALOG)).toBe(0)
  // It may be free by now: the review is made again, and only read.
  await press('Abrir nova conferência')
  expect(times(asked, PREVIEW)).toBe(2)
})

test('without the certificate of the team there is no way to send', async () => {
  await open([1], { [PREVIEW]: { itens: [item(1)], certificado: null } })
  expect(await screen.findByText(/precisa cadastrar o certificado digital/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /Assinar e protocolar \d/ })).toBeNull()
  expect(screen.getByRole('checkbox', { name: 'Pedido de urgência?' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Tipo de movimento' })).toBeDisabled()
})

test('some refused: says how many went and why the others did not, and only reviews those again', async () => {
  await open([1, 2], {
    [ORDER]: {
      enfileirados: [1],
      recusados: [{ id: 2, motivo: 'Protocolo em andamento.' }]
    }
  })
  await screen.findByText('Peças para protocolo (2)')
  await readReview()
  await confirm(send(2))
  expect(
    screen.getByText('1 processo na fila de protocolo. Acompanhe a situação na lista.')
  ).toBeVisible()
  expect(screen.getByText('Fora do envio (1)')).toBeVisible()
  expect(screen.getByText('0002-2')).toBeVisible()
  expect(screen.getByText('Protocolo em andamento.')).toBeVisible()
  expect(screen.queryByRole('button', { name: /^Assinar e protocolar/ })).toBeNull()
  expect(toasts()).toEqual([])

  await press('Abrir nova conferência')
  expect(await screen.findByText('Peças para protocolo (1)')).toBeVisible()
  expect(asked.filter(({ what }) => what === PREVIEW).map(({ body }) => body)).toEqual([
    { ids: [1, 2] },
    { ids: [2] }
  ])
  expect(times(asked, ORDER)).toBe(1)
})

test('a request that lost its answer leaves every case of it in doubt', async () => {
  await open([1, 2], {
    [ORDER]: () => {
      throw new Dropped()
    },
    [`GET ${BASE}/processos/1`]: {
      id: 1,
      sistema: 'projudi',
      numero: '0001-1',
      status: 'protocolando',
      mensagem: 'Assinando os PDFs com o certificado da equipe.',
      protocolos: [
        {
          id: 5,
          estado: 'enviando',
          mensagem: 'Assinando os PDFs com o certificado da equipe.',
          atualizado_em: '2099-01-01T00:00:00Z',
          usuario: 'Helena Duarte'
        }
      ],
      renuncias: [],
      renuncia_atos: [],
      recibos_renuncia: []
    },
    [`GET ${BASE}/processos/2`]: {
      id: 2,
      sistema: 'projudi',
      numero: '0002-2',
      status: 'concluido',
      mensagem: '',
      protocolos: [],
      renuncias: [],
      renuncia_atos: [],
      recibos_renuncia: []
    }
  })
  await screen.findByText('Peças para protocolo (2)')
  await readReview()
  await confirm(send(2))
  expect(screen.getByText('O resultado deste pedido não é conhecido.')).toBeVisible()
  expect(
    screen.getByText(/Confira a situação dos processos antes de tentar novamente\.$/)
  ).toBeVisible()
  expect(await screen.findByText('Protocolando')).toBeVisible()
  expect(screen.getByText('Assinando os PDFs com o certificado da equipe.')).toBeVisible()
  expect(screen.getByText('Este pedido ainda não aparece no processo.')).toBeVisible()
  expect(screen.getAllByRole('button', { name: 'Conferir protocolo' })).toHaveLength(2)
  expect(screen.queryByRole('button', { name: /Assinar e protocolar/ })).toBeNull()
  expect(refresh).toHaveBeenCalled()
})

describe('PDFs of the phone', () => {
  test('goes up to the server at once, and can be taken out even while it goes', async () => {
    const upload = later()
    await open([1], { [UPLOAD]: () => upload.promise })
    await screen.findByText('Peças para protocolo (1)')
    pick({ name: 'Recibo.pdf' })
    await press('Adicionar outros documentos em PDF a 0001-1')
    expect(await screen.findByText('Enviando…')).toBeVisible()
    await fireEvent.changeText(screen.getByLabelText('Descrição do documento'), 'Recibo')
    await readReview()
    expect(button(send(1))).toBeDisabled()

    await press('Remover Recibo.pdf')
    expect(screen.queryByText('Recibo.pdf')).toBeNull()
    await upload.answer({ token: 'tarde', nome: 'Recibo.pdf', bytes: 1 })
    await confirm(send(1))
    expect((asked.at(-1)!.body!.itens as { anexos: unknown[] }[])[0]!.anexos).toEqual([])
  })

  test('leaves no copy on the phone when the review closes', async () => {
    let uploads = 0
    await open([1], { [UPLOAD]: () => ({ token: `t${++uploads}`, nome: 'x', bytes: 1 }) })
    await screen.findByText('Peças para protocolo (1)')
    pick({ name: 'Recibo.pdf' }, { name: 'foto.png' })
    await press('Adicionar outros documentos em PDF a 0001-1')
    expect(deleteFile).not.toHaveBeenCalled()
    await press('Fechar')
    await press('Sair sem enviar')
    expect(jest.mocked(deleteFile).mock.calls.map(([uri]) => uri)).toEqual([
      'copia-Recibo.pdf',
      'copia-foto.png'
    ])
  })

  test('what is typed while a PDF goes up is kept', async () => {
    const upload = later()
    await open([1], { [UPLOAD]: () => upload.promise })
    await screen.findByText('Peças para protocolo (1)')
    pick({ name: 'Recibo.pdf' })
    await press('Adicionar outros documentos em PDF a 0001-1')
    await fireEvent.changeText(await screen.findByLabelText('Descrição do documento'), 'Recibo')
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Pedido de urgência?' }))
    await upload.answer({ token: 't', nome: 'Recibo.pdf', bytes: 1 })
    expect(screen.queryByText('Enviando…')).toBeNull()
    expect(screen.getByLabelText('Descrição do documento')).toHaveDisplayValue('Recibo')
    expect(screen.getByRole('checkbox', { name: 'Pedido de urgência?' })).toBeChecked()
  })

  test('one the server refuses leaves the list, with the reason', async () => {
    await open([1], {
      [UPLOAD]: () => {
        throw new Refusal(400, 'O anexo precisa ter conteúdo e no máximo 30 MB.')
      }
    })
    await screen.findByText('Peças para protocolo (1)')
    pick({ name: 'Enorme.pdf' })
    await press('Adicionar outros documentos em PDF a 0001-1')
    expect(toasts()).toEqual(['error: Enorme.pdf: O anexo precisa ter conteúdo e no máximo 30 MB.'])
    expect(screen.queryByText('Enorme.pdf')).toBeNull()
  })

  test('takes only PDFs with content, and at most ten', async () => {
    let uploads = 0
    await open([1], { [UPLOAD]: () => ({ token: `t${++uploads}`, nome: 'x', bytes: 1 }) })
    await screen.findByText('Peças para protocolo (1)')
    pick({ name: 'foto.png' }, { name: 'vazio.pdf', size: 0 })
    await press('Adicionar outros documentos em PDF a 0001-1')
    expect(toasts()).toEqual(['error: Selecione um arquivo PDF com conteúdo.'])
    expect(times(asked, UPLOAD)).toBe(0)

    pick(...Array.from({ length: 12 }, (_, index) => ({ name: `${index + 1}.pdf` })))
    await press('Adicionar outros documentos em PDF a 0001-1')
    expect(toasts()).toContain('warning: São no máximo 10 documentos a mais por processo.')
    expect(times(asked, UPLOAD)).toBe(10)
    expect(screen.queryByText('11.pdf')).toBeNull()
    expect(button('Adicionar outros documentos em PDF a 0001-1')).toBeDisabled()
  })
})

test('a preview that fails sends nothing and can be asked again', async () => {
  let fails = true
  await open([1], {
    [PREVIEW]: () => {
      if (fails) throw new Refusal(500, 'O robô dos tribunais não está respondendo.')
      return { itens: [item(1)], certificado: certificate }
    }
  })
  expect(await screen.findByText('Não foi possível carregar')).toBeVisible()
  expect(screen.getByText('O robô dos tribunais não está respondendo.')).toBeVisible()
  expect(screen.queryByRole('button', { name: /Assinar e protocolar/ })).toBeNull()
  fails = false
  await press('Tentar novamente')
  expect(await screen.findByText('Peças para protocolo (1)')).toBeVisible()
  expect(within(screen.getByTestId('conferencia')).getByText('0001-1')).toBeVisible()
  expect(times(asked, ORDER)).toBe(0)
})
