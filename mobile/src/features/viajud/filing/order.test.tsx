import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, fireEvent, screen } from '@testing-library/react-native'
import { router } from 'expo-router'
import { useKeyboardState, type IKeyboardState } from 'react-native-keyboard-controller'

import { routes } from '@/navigation/routes'
import { useNetwork } from '@/realtime/network'
import { useSession } from '@/session/store'
import { useToasts } from '@/ui/toast'
import {
  button,
  confirm,
  drawApp,
  later,
  openApp,
  openReview,
  press,
  readReview,
  scrollReview,
  times,
  toasts
} from '../../../../testes/court'
import { signInAs } from '../../../../testes/render'
import { Dropped, Refusal, serve, type Asked } from '../../../../testes/server'
import { runCaseAction } from '../actions'
import { showUnanswered } from './order'

// What every order to a court has in common, seen in the simplest of them: waiving one deadline.

const PREVIEW = 'POST /api/v1/viajud/renuncias/projudi/previa'
const ORDER = 'POST /api/v1/viajud/renuncias/projudi'
const CASE = 'GET /api/v1/viajud/processos/12'
const KEY = 'a'.repeat(64)
const NUMBER = '0001200-00.2026.8.16.0999'
const CHECK = 'Conferi essa pendência e confirmo que posso renunciar a este prazo.'
const CONFIRM = 'Confirmar renúncia deste prazo'

const preview = {
  id: 12,
  numero: NUMBER,
  versao: 1,
  assinatura: 'f0f0f0f0f0f0f0f0',
  chave: KEY,
  ato: { evento: 'PROFERIDO DESPACHO', data_envio: '15/12/2026', situacao: 'cumprimento' },
  tem_peca: false,
  depende_do_cliente: true,
  conferir_cliente: true,
  outras_sem_ciencia: 0,
  restantes: 0,
  justificativa: ''
}

const record = {
  id: 1,
  processo_id: 12,
  chave: KEY,
  versao: 1,
  ato: preview.ato,
  usuario_id: 7,
  usuario: 'Helena Duarte',
  ciencia: false,
  recibo: null,
  atualizado_em: '2026-12-22T17:30:00Z'
}
const theCase = {
  id: 12,
  sistema: 'projudi',
  numero: NUMBER,
  status: 'sem_peca',
  mensagem: 'Análise concluída, sem peça.',
  estado_renuncia: null,
  mensagem_renuncia: '',
  recibos_renuncia: [],
  renuncia_atos: [{ chave: KEY, estado: null, recibo: null, mensagem: '', pode: true, motivo: '' }],
  protocolos: [],
  renuncias: []
}
/** The case while the court is being asked, by an order that has just arrived. */
const running = () => ({
  ...theCase,
  status: 'protocolando',
  estado_renuncia: 'preparando',
  mensagem_renuncia: 'Na fila de renúncia de prazo.',
  renuncia_atos: [
    { ...theCase.renuncia_atos[0], estado: 'preparando', mensagem: 'Na fila de renúncia de prazo.' }
  ],
  renuncias: [
    {
      ...record,
      estado: 'preparando',
      mensagem: 'Na fila de renúncia de prazo.',
      atualizado_em: new Date().toISOString()
    }
  ]
})

let asked: Asked[]

/** openWaiver opens the review, ticks its check and reads it to the end. */
async function openWaiver(order: unknown) {
  asked = serve({ [PREVIEW]: preview, [ORDER]: order, [CASE]: theCase })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await fireEvent.press(await screen.findByRole('checkbox', { name: CHECK }))
  await readReview()
}

// Whatever a test does, one touch is one order.
afterEach(() => expect(times(asked, ORDER)).toBeLessThanOrEqual(1))

test('two touches in the same instant send one order', async () => {
  const { promise, answer } = later()
  await openWaiver(() => promise)
  // The button as it was drawn, before anything could take it away.
  const touch = button(CONFIRM).props.onClick as (event: object) => void
  await act(async () => {
    touch({})
    touch({})
  })
  expect(times(asked, ORDER)).toBe(1)
  await answer({ ok: true })
  expect(times(asked, ORDER)).toBe(1)
})

test('while the order is on its way the screen cannot be left', async () => {
  const { promise, answer } = later()
  await openWaiver(() => promise)
  await press(CONFIRM)
  expect(button('Fechar')).toBeDisabled()
  expect(button(CONFIRM)).toBeBusy()
  expect(screen.getByRole('checkbox', { name: CHECK })).toBeDisabled()
  expect(screen.getByText('Enviando… Aguarde a resposta nesta tela.')).toBeOnTheScreen()
  await act(async () => router.back())
  await act(async () => router.dismissAll())
  expect(screen.getByText(NUMBER)).toBeOnTheScreen()

  await answer({ ok: true })
  expect(screen.queryByText(NUMBER)).toBeNull()
  expect(screen.getByText('Lista')).toBeOnTheScreen()
  expect(toasts()).toEqual(['success: Renúncia na fila. Acompanhe a situação na lista.'])
})

test('an order whose screen was taken away still ends, once, and says how', async () => {
  const { promise, answer } = later()
  await openWaiver(() => promise)
  await press(CONFIRM)
  // The office took the permission away meanwhile.
  await act(async () => signInAs(['viajud:read']))
  expect(screen.queryByText(NUMBER)).toBeNull()
  await answer({ ok: true })
  expect(times(asked, ORDER)).toBe(1)
  expect(toasts()).toEqual(['success: Renúncia na fila. Acompanhe a situação na lista.'])
})

test('leaving with something filled in asks first, and sends nothing', async () => {
  await openWaiver({ ok: true })
  await press('Fechar')
  expect(screen.getByText('Sair desta conferência?')).toBeOnTheScreen()
  await press('Continuar aqui')
  expect(screen.getByRole('checkbox', { name: CHECK })).toBeChecked()

  await press('Fechar')
  await press('Sair sem enviar')
  expect(screen.queryByText(NUMBER)).toBeNull()
  expect(times(asked, ORDER)).toBe(0)
})

test('leaving a review nobody touched asks nothing', async () => {
  asked = serve({ [PREVIEW]: preview })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await screen.findByText(NUMBER)
  await press('Fechar')
  expect(screen.queryByText(NUMBER)).toBeNull()
  expect(screen.queryByText('Sair desta conferência?')).toBeNull()
})

test('the last button only works with the end of the review on the screen', async () => {
  asked = serve({ [PREVIEW]: { ...preview, conferir_cliente: false }, [ORDER]: { ok: true } })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await screen.findByText(NUMBER)
  await scrollReview(0)
  await act(async () => jest.advanceTimersByTime(5000))
  expect(button(CONFIRM)).toBeDisabled()
  expect(screen.getByText('Leia até o fim para liberar o botão.')).toBeOnTheScreen()
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(0)

  await readReview()
  expect(button(CONFIRM)).toBeEnabled()
  // Going back up to check something takes it away again.
  await scrollReview(300)
  expect(button(CONFIRM)).toBeDisabled()
})

test('a touch meant for what was there an instant ago never sends the order', async () => {
  asked = serve({ [PREVIEW]: { ...preview, conferir_cliente: false }, [ORDER]: { ok: true } })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await screen.findByText(NUMBER)
  // The review has just appeared, under a finger that touched the last screen: a second touch comes in half
  // a second.
  await scrollReview(1200)
  await act(async () => jest.advanceTimersByTime(500))
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(0)
  await confirm(CONFIRM)
  expect(times(asked, ORDER)).toBe(1)
})

test('the last thing filled in does not free the button at once', async () => {
  asked = serve({ [PREVIEW]: preview, [ORDER]: { ok: true } })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await screen.findByText(NUMBER)
  await readReview()
  await fireEvent.press(screen.getByRole('checkbox', { name: CHECK }))
  await act(async () => jest.advanceTimersByTime(500))
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(0)
  await confirm(CONFIRM)
  expect(times(asked, ORDER)).toBe(1)
})

test('with the keyboard still leaving the screen the button does not work', async () => {
  const keyboard = { isVisible: true } as IKeyboardState
  jest.mocked(useKeyboardState).mockImplementation((select) => select?.(keyboard) as never)
  await openWaiver({ ok: true })
  await confirm(CONFIRM)
  keyboard.isVisible = false
  expect(times(asked, ORDER)).toBe(0)

  await scrollReview(0)
  await readReview()
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(1)
})

test('without connection nothing is sent, and the review stays for when it comes back', async () => {
  await openWaiver({ ok: true })
  await act(async () => useNetwork.setState({ online: false }))
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(0)
  expect(toasts()).toEqual(['error: Sem conexão com a internet. Nada foi enviado.'])

  // The connection coming back sends nothing by itself.
  await act(async () => useNetwork.setState({ online: true }))
  await act(async () => jest.advanceTimersByTime(60_000))
  expect(times(asked, ORDER)).toBe(0)
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(1)
})

test('a refusal says why and only offers a new review, made of a new preview', async () => {
  await openWaiver(() => {
    throw new Refusal(400, 'A análise ou as intimações mudaram. Confira a seleção novamente.')
  })
  await press(CONFIRM)
  expect(
    screen.getByText(
      'A análise ou as intimações mudaram. Confira a seleção novamente. Confira a situação do processo antes de tentar novamente.'
    )
  ).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: CONFIRM })).toBeNull()

  expect(times(asked, PREVIEW)).toBe(1)
  await press('Abrir nova conferência')
  expect(times(asked, PREVIEW)).toBe(2)
  // Nothing of the old review is kept.
  expect(await screen.findByRole('checkbox', { name: CHECK })).not.toBeChecked()
  expect(times(asked, ORDER)).toBe(1)
})

const lost: [string, () => never][] = [
  [
    'the connection drops',
    () => {
      throw new Dropped()
    }
  ],
  [
    'the robot stops answering with the order in hand',
    () => {
      throw new Refusal(
        500,
        'O robô dos tribunais não está respondendo. Tente de novo em instantes; se continuar, avise o administrador.'
      )
    }
  ]
]
test.each(lost)(
  'when %s the result is not known: it is said, and never sent again',
  async (_, order) => {
    await openWaiver(order)
    await press(CONFIRM)
    expect(screen.getByText('O resultado deste pedido não é conhecido.')).toBeOnTheScreen()
    expect(
      screen.getByText(/Confira a situação do processo antes de tentar novamente\.$/)
    ).toBeOnTheScreen()
    expect(screen.queryByText(/Tente de novo/)).toBeNull()
    expect(screen.queryByRole('button', { name: CONFIRM })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir nova conferência' })).toBeNull()

    // The connection coming and going, and time, change nothing.
    await act(async () => useNetwork.setState({ online: false }))
    await act(async () => useNetwork.setState({ online: true }))
    await act(async () => jest.advanceTimersByTime(10 * 60_000))
    expect(times(asked, ORDER)).toBe(1)
  }
)

test('an answer that takes too long is given up, and the result is not known', async () => {
  await openWaiver(() => new Promise(() => undefined))
  await press(CONFIRM)
  await act(async () => jest.advanceTimersByTime(5 * 60_000))
  expect(await screen.findByText('O resultado deste pedido não é conhecido.')).toBeOnTheScreen()
  expect(times(asked, ORDER)).toBe(1)
})

test('without an answer the case is read again, shown, and leads to where it is checked', async () => {
  let now: unknown = theCase
  asked = serve({
    [PREVIEW]: preview,
    [ORDER]: () => {
      now = running()
      throw new Dropped()
    },
    [CASE]: () => now
  })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await fireEvent.press(await screen.findByRole('checkbox', { name: CHECK }))
  await readReview()
  await press(CONFIRM)
  expect(await screen.findByText('Renúncia em andamento')).toBeOnTheScreen()
  expect(screen.getByText('Na fila de renúncia de prazo.')).toBeOnTheScreen()

  await press('Conferir renúncia')
  expect(screen.getByText('Página do processo')).toBeOnTheScreen()
  expect(screen).toHavePathnameWithParams('/processo/12?aba=intimacoes')
  // The review is gone: going back is to the list.
  await act(async () => router.back())
  expect(screen.getByText('Lista')).toBeOnTheScreen()
})

test('opened from the page of the case, it leads back to that same page', async () => {
  asked = serve({
    [PREVIEW]: preview,
    [ORDER]: () => {
      throw new Dropped()
    },
    [CASE]: theCase
  })
  await openApp()
  await openReview(routes.case(12))
  await openReview(routes.waiveProjudi(12, KEY))
  await fireEvent.press(await screen.findByRole('checkbox', { name: CHECK }))
  await readReview()
  await press(CONFIRM)
  await press('Conferir renúncia')
  expect(screen).toHavePathnameWithParams('/processo/12?aba=intimacoes')
  await act(async () => router.back())
  expect(screen).toHavePathname('/')
})

test('an order that is not on the case is not said to be there', async () => {
  await openWaiver(() => {
    throw new Dropped()
  })
  await press(CONFIRM)
  expect(await screen.findByText('Este pedido ainda não aparece no processo.')).toBeOnTheScreen()
})

test('how an older order ended is not told as if it were of this one', async () => {
  const failed = { ...record, estado: 'falhou', mensagem: 'O Projudi não abriu. Nada foi enviado.' }
  asked = serve({
    [PREVIEW]: preview,
    [ORDER]: () => {
      throw new Dropped()
    },
    [CASE]: {
      ...theCase,
      renuncia_atos: [{ ...theCase.renuncia_atos[0], estado: 'falhou', mensagem: failed.mensagem }],
      renuncias: [failed]
    }
  })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await fireEvent.press(await screen.findByRole('checkbox', { name: CHECK }))
  await readReview()
  await press(CONFIRM)
  expect(await screen.findByText('Este pedido ainda não aparece no processo.')).toBeOnTheScreen()
  expect(screen.queryByText(/Nada foi enviado/)).toBeNull()
})

test('a waiver that went through shows its protocol number', async () => {
  asked = serve({
    [PREVIEW]: preview,
    [ORDER]: () => {
      throw new Dropped()
    },
    [CASE]: () => ({
      ...running(),
      status: 'sem_peca',
      renuncia_atos: [{ ...theCase.renuncia_atos[0], estado: 'cumprido', recibo: '000123' }],
      renuncias: [{ ...running().renuncias[0], estado: 'cumprido', recibo: '000123' }]
    })
  })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await fireEvent.press(await screen.findByRole('checkbox', { name: CHECK }))
  await readReview()
  await press(CONFIRM)
  expect(await screen.findByText(/000123/)).toBeOnTheScreen()
})

test('a session that is over at the moment of sending says that the order did not go', async () => {
  await openWaiver(() => {
    throw new Refusal(401, 'Sessão inválida ou expirada')
  })
  await press(CONFIRM)
  expect(toasts()).toEqual([
    'error: Sessão inválida ou expirada Confira a situação do processo antes de tentar novamente.'
  ])
})

test('a doubt whose screen goes with the session is told to the same person later', async () => {
  await openWaiver(() => {
    throw new Dropped()
  })
  await press(CONFIRM)
  expect(screen.getByText('O resultado deste pedido não é conhecido.')).toBeOnTheScreen()
  await act(async () => useSession.setState({ status: 'signedOut' }))
  await screen.unmount()
  expect(await AsyncStorage.getItem('vjud.pedido')).not.toBeNull()
  signInAs(['viajud:read', 'viajud:file'])
  await drawApp()
  await act(async () => showUnanswered())
  expect(await screen.findByText('O resultado deste pedido não é conhecido.')).toBeOnTheScreen()
})

test('a doubt is of one office: who has the same number in another one is not told', async () => {
  await openWaiver(() => {
    throw new Dropped()
  })
  await press(CONFIRM)
  await act(async () => useSession.setState({ status: 'signedOut' }))
  await screen.unmount()
  const enter = async (server?: string) => {
    signInAs(['viajud:read', 'viajud:file'])
    const { credential } = useSession.getState()
    if (server) useSession.setState({ credential: { ...credential!, server } })
    await drawApp()
    await act(async () => showUnanswered())
  }
  await enter('https://outro.exemplo.invalid')
  expect(screen.queryByText('O resultado deste pedido não é conhecido.')).toBeNull()
  await screen.unmount()
  await enter()
  expect(await screen.findByText('O resultado deste pedido não é conhecido.')).toBeOnTheScreen()
})

test('who may no longer file is told once of an order without an answer, and sees the case', async () => {
  await openWaiver(() => new Promise(() => undefined))
  await press(CONFIRM)
  const kept = await AsyncStorage.getItem('vjud.pedido')
  await screen.unmount()
  await AsyncStorage.setItem('vjud.pedido', kept!)
  signInAs(['viajud:read'])
  useToasts.setState({ items: [] })
  await drawApp()
  await act(async () => showUnanswered())
  expect(screen).toHavePathnameWithParams('/processo/12?aba=intimacoes')
  expect(toasts()).toEqual([expect.stringMatching(/^warning: O resultado deste pedido não é/)])
  expect(await AsyncStorage.getItem('vjud.pedido')).toBeNull()
})

test('a link from outside cannot say that there is an order without an answer', async () => {
  asked = serve({ [PREVIEW]: preview })
  await openApp()
  await openReview('/renuncia/projudi?id=12&chave=k&semResposta=1')
  expect(await screen.findByRole('checkbox', { name: CHECK })).toBeOnTheScreen()
  expect(screen.queryByText('O resultado deste pedido não é conhecido.')).toBeNull()
})

test('two touches on what opens a review open one', async () => {
  asked = serve({ [PREVIEW]: preview })
  await openApp()
  const item = { ...theCase, sistema: 'eproc' } as never
  await act(async () => {
    void runCaseAction({ action: 'renunciar' } as never, item)
    void runCaseAction({ action: 'renunciar' } as never, item)
  })
  expect(screen).toHavePathname('/renuncia/eproc')
  await act(async () => router.back())
  expect(screen).toHavePathname('/')
})

test('without connection the situation cannot be read, and nothing says the order did not go', async () => {
  asked = serve({
    [PREVIEW]: preview,
    [ORDER]: () => {
      throw new Dropped()
    },
    [CASE]: () => {
      throw new Dropped()
    }
  })
  await openApp()
  await openReview(routes.waiveProjudi(12, KEY))
  await fireEvent.press(await screen.findByRole('checkbox', { name: CHECK }))
  await readReview()
  await press(CONFIRM)
  await act(async () => jest.advanceTimersByTime(10_000))
  expect(await screen.findByText('Sem conexão com a internet')).toBeOnTheScreen()
  expect(screen.queryByText(/Nada foi enviado/)).toBeNull()
  expect(screen.queryByText(/Tentar novamente/)).toBeNull()
  await press('Atualizar a situação')
  expect(times(asked, ORDER)).toBe(1)
})

test('an app closed in the middle tells it when it opens again, and sends nothing', async () => {
  await openWaiver(() => new Promise(() => undefined))
  await press(CONFIRM)
  expect(times(asked, ORDER)).toBe(1)

  // The process ends without saying anything to the screen: what is left is what was on the phone.
  const kept = await AsyncStorage.getItem('vjud.pedido')
  expect(kept).not.toContain(NUMBER)
  await screen.unmount()
  await AsyncStorage.setItem('vjud.pedido', kept!)
  asked = serve({ [CASE]: running() })
  await drawApp()
  await act(async () => showUnanswered())
  expect(await screen.findByText('O resultado deste pedido não é conhecido.')).toBeOnTheScreen()
  expect(screen.getByText(/O app foi fechado antes de a confirmação chegar/)).toBeOnTheScreen()
  expect(await screen.findByText('Renúncia em andamento')).toBeOnTheScreen()
  expect(new Set(asked.map(({ what }) => what))).toEqual(new Set([CASE]))

  // Seen once, it is not told again.
  await press('Fechar')
  await act(async () => showUnanswered())
  expect(screen.queryByText('O resultado deste pedido não é conhecido.')).toBeNull()
})

test('an order that was answered leaves nothing to tell', async () => {
  await openWaiver({ ok: true })
  await press(CONFIRM)
  expect(await AsyncStorage.getItem('vjud.pedido')).toBeNull()
})

test("another person's order is not told to who signs in later", async () => {
  await openWaiver(() => new Promise(() => undefined))
  await press(CONFIRM)
  signInAs(['viajud:read', 'viajud:file'], { id: 8 })
  await act(async () => showUnanswered())
  expect(screen.queryByText('O resultado deste pedido não é conhecido.')).toBeNull()
})

test('without the permission to file nothing is read or offered', async () => {
  asked = serve({ [PREVIEW]: preview })
  await openApp(['viajud:read', 'viajud:write'])
  await openReview(routes.waiveProjudi(12, KEY))
  expect(screen.getByText('Permissão negada')).toBeOnTheScreen()
  expect(screen.queryByRole('button', { name: CONFIRM })).toBeNull()
  expect(asked).toEqual([])
})
