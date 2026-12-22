import { fireEvent, screen } from '@testing-library/react-native'

import { routes } from '@/navigation/routes'
import {
  button,
  confirm,
  openApp,
  openReview,
  pause,
  press,
  readReview,
  times
} from '../../../../testes/court'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'

const BASE = '/api/v1/viajud'
const KEY = 'c'.repeat(64)

let asked: Asked[]

const isOrder = ({ what }: Asked) => /\/(renuncias\/projudi|eproc\/renunciar)$/.test(what)
const orders = () => asked.filter(isOrder).map(({ what, body }) => [what, body])

afterEach(() => expect(orders().length).toBeLessThanOrEqual(1))

describe('on Projudi', () => {
  const PREVIEW = `POST ${BASE}/renuncias/projudi/previa`
  const ORDER = `POST ${BASE}/renuncias/projudi`
  const CONFIRM = 'Confirmar renúncia deste prazo'
  const preview = {
    id: 12,
    numero: '0001-1',
    versao: 4,
    assinatura: 'sig',
    chave: KEY,
    ato: {
      evento: 'JUNTADA DE PETIÇÃO (15 dias úteis)',
      data_envio: '15/12/2026',
      destino: 'Advogado',
      linhas: ['Supermercado Fictício Ltda', '2º Juizado Especial Cível'],
      ultimo_dia_ciencia: '',
      inicio_prazo: '16/12/2026',
      final_prazo: '23/12/2026',
      situacao: 'cumprimento'
    },
    tem_peca: true,
    depende_do_cliente: false,
    conferir_cliente: false,
    outras_sem_ciencia: 2,
    restantes: 2,
    justificativa: ''
  }

  async function open(values: object = {}, order: unknown = { ok: true }) {
    asked = serve({ [PREVIEW]: { ...preview, ...values }, [ORDER]: order })
    await openApp()
    await openReview(routes.waiveProjudi(12, KEY))
  }

  test('shows the notice in full and waives that one only', async () => {
    await open()
    expect(await screen.findByText('JUNTADA DE PETIÇÃO (15 dias úteis)')).toBeVisible()
    expect(screen.getByText('16/12/2026 a 23/12/2026')).toBeVisible()
    expect(screen.getByText('Advogado')).toBeVisible()
    expect(screen.getByText(/^Este processo tem mais 2 intimações\./)).toBeVisible()
    expect(screen.getByText(/das outras 2 intimações deste processo/)).toBeVisible()
    expect(
      screen.getByText(
        'Ao confirmar, você autoriza abrir esta intimação no Projudi e encerrar o prazo dela. A peça gerada ficará disponível para consulta. Para protocolar pelos prazos restantes, atualize a lista e gere uma nova versão baixando os autos.'
      )
    ).toBeVisible()
    expect(asked[0]!.body).toEqual({ id: 12, chave: KEY })
    await readReview()
    await confirm(CONFIRM)
    expect(orders()).toEqual([
      [
        ORDER,
        {
          id: 12,
          chave: KEY,
          versao: 4,
          assinatura: 'sig',
          confirmar: true,
          confirmar_pendencia_cliente: false
        }
      ]
    ])
  })

  test('waits for the check about the client, which never comes ticked', async () => {
    await open({ conferir_cliente: true, tem_peca: false, restantes: 0 })
    expect(
      await screen.findByText('A análise não registrou se ainda há pendência do cliente.')
    ).toBeVisible()
    const check = screen.getByRole('checkbox', {
      name: 'Conferi essa pendência e confirmo que posso renunciar a este prazo.'
    })
    expect(check).not.toBeChecked()
    await readReview()
    expect(button(CONFIRM)).toBeDisabled()
    expect(screen.getByText('Falta conferir a pendência do cliente.')).toBeVisible()
    await fireEvent.press(check)
    await confirm(CONFIRM)
    expect(orders()[0]![1]).toMatchObject({ confirmar_pendencia_cliente: true })
  })

  test('when it is not possible now, gives the reason and no button', async () => {
    asked = serve({
      [PREVIEW]: { id: 12, numero: '0001-1', motivo: 'O prazo já foi renunciado.' }
    })
    await openApp()
    await openReview(routes.waiveProjudi(12, KEY))
    expect(await screen.findByText('O prazo já foi renunciado.')).toBeVisible()
    expect(screen.getByText('0001-1')).toBeVisible()
    expect(screen.queryByRole('button', { name: CONFIRM })).toBeNull()
  })
})

describe('on eproc', () => {
  const PREVIEW = `POST ${BASE}/processos/30/eproc/renuncia/previa`
  const ORDER = `POST ${BASE}/processos/30/eproc/renunciar`
  const deadline = (seq: number, pendente = false) => ({
    seq,
    ato: seq === 9 ? '' : 'Intimação eletrônica',
    data: '11/12/2026 17:08:19',
    fim: pendente ? '' : '28/12/2026 23:59:59',
    pendente
  })
  const stuck = [
    {
      id: '71',
      nome: 'Contrato.pdf',
      tamanho: '412 KB',
      enviado: '19/12/2026 19:10',
      processo: '5009-9'
    },
    { id: '72', nome: '', tamanho: '', enviado: '', processo: '' }
  ]
  const preview = {
    id: 30,
    numero: '5001-1',
    versao: 1,
    assinatura: 'sig',
    prazos: [deadline(14)],
    abrir: false,
    tem_peca: false,
    depende_do_cliente: false,
    conferir_cliente: false,
    justificativa: 'O processo foi encerrado por acordo.',
    parados: [] as typeof stuck
  }

  async function open(values: Partial<typeof preview> = {}, order: unknown = { ok: true, id: 1 }) {
    asked = serve({
      [PREVIEW]: { ...preview, ...values },
      [ORDER]: order,
      [`GET ${BASE}/processos/30`]: {
        id: 30,
        sistema: 'eproc',
        numero: '5001-1',
        status: 'sem_peca',
        protocolos: [],
        renuncias: []
      }
    })
    await openApp()
    await openReview(routes.waiveEproc(30))
    await screen.findByText('5001-1')
  }

  test('waives the only deadline of the case, with exactly this body', async () => {
    await open()
    expect(
      screen.getByText(
        'Evento 14 · Intimação eletrônica · enviada em 11/12/2026 17:08:19 · prazo até 28/12/2026 23:59:59'
      )
    ).toBeVisible()
    expect(screen.getByText('O processo foi encerrado por acordo.')).toBeVisible()
    await readReview()
    await confirm('Confirmar renúncia do prazo')
    expect(orders()).toEqual([
      [
        ORDER,
        {
          versao: 1,
          assinatura: 'sig',
          confirmar: true,
          confirmar_pendencia_cliente: false,
          retirar: []
        }
      ]
    ])
  })

  test('lists every deadline that ends, and which notice will be opened', async () => {
    await open({
      prazos: [deadline(14), deadline(9, true)],
      abrir: true,
      conferir_cliente: true,
      depende_do_cliente: true
    })
    expect(screen.getByText('Prazos a renunciar (todos os 2 deste processo):')).toBeVisible()
    expect(screen.getByText('Evento 9 · Intimação · enviada em 11/12/2026 17:08:19')).toBeVisible()
    expect(screen.getByText('Ainda não aberta')).toBeVisible()
    expect(screen.getByText(/^Há intimação que ainda não foi aberta no eproc\./)).toBeVisible()
    expect(screen.getByText(/encerrando os prazos acima\.$/)).toBeVisible()
    await readReview()
    expect(button('Confirmar renúncia dos prazos')).toBeDisabled()
    await fireEvent.press(
      screen.getByRole('checkbox', {
        name: 'Conferi essa pendência e confirmo que posso renunciar a estes prazos.'
      })
    )
    await pause()
    expect(button('Confirmar renúncia dos prazos')).toBeEnabled()
  })

  test('takes the stuck PDFs out only when asked, all of them, and the button says so', async () => {
    await open({ parados: stuck })
    expect(screen.getByText('PDFs parados no eproc (2)')).toBeVisible()
    expect(
      screen.getByText(
        'Contrato.pdf · 412 KB · incluído em 19/12/2026 19:10 · associado ao processo 5009-9'
      )
    ).toBeVisible()
    expect(screen.getByText('PDF sem nome')).toBeVisible()
    await readReview()
    // It is not needed to go on.
    expect(button('Confirmar renúncia do prazo')).toBeEnabled()
    const remove = screen.getByRole('checkbox', {
      name: 'Conferi: estes PDFs não serão mais usados. Excluir do eproc antes de renunciar.'
    })
    expect(remove).not.toBeChecked()
    await fireEvent.press(remove)
    await confirm('Excluir 2 PDFs e renunciar')
    expect(orders()[0]![1]).toMatchObject({ retirar: ['71', '72'] })
  })

  test('a list of stuck PDFs that changed is refused, and the new review starts clean', async () => {
    await open({ parados: stuck }, () => {
      throw new Refusal(
        409,
        'A lista de PDFs parados no eproc mudou. Abra novamente a confirmação.'
      )
    })
    await readReview()
    await fireEvent.press(screen.getByRole('checkbox', { name: /^Conferi: estes PDFs/ }))
    await confirm('Excluir 2 PDFs e renunciar')
    expect(
      screen.getByText(
        'A lista de PDFs parados no eproc mudou. Abra novamente a confirmação. Confira a situação do processo antes de tentar novamente.'
      )
    ).toBeVisible()
    await press('Abrir nova conferência')
    expect(times(asked, PREVIEW)).toBe(2)
    expect(await screen.findByRole('checkbox', { name: /^Conferi: estes PDFs/ })).not.toBeChecked()
  })

  test('a lost connection leaves the waiver in doubt, with no way to send it again', async () => {
    await open({}, () => {
      throw new Dropped()
    })
    await readReview()
    await confirm('Confirmar renúncia do prazo')
    expect(screen.getByText('O resultado deste pedido não é conhecido.')).toBeVisible()
    expect(await screen.findByText('Este pedido ainda não aparece no processo.')).toBeVisible()
    expect(screen.queryByRole('button', { name: /renúncia do prazo/ })).toBeNull()
    await press('Conferir renúncia')
    expect(screen).toHavePathnameWithParams('/processo/30?aba=intimacoes')
  })
})
