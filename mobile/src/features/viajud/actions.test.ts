import { router } from 'expo-router'

import { ApiError } from '@/api/errors'
import type { FilingRecord, ViajudCase, WaiverRecord } from '@/api/types/viajud'
import { viajudApi } from '@/api/viajud'
import * as menus from '@/ui/menus'
import { useToasts } from '@/ui/toast'
import { runCaseAction, settleRecord } from './actions'
import * as live from './live'

jest.mock('@/api/viajud')
jest.mock('@/features/arquivos/files', () => ({ shareBytes: jest.fn() }))

const item = { id: 12, numero: '0001223-00.2026.8.16.0999', sistema: 'projudi' } as ViajudCase
const eprocItem = { ...item, sistema: 'eproc_tjsc' }
const toasts = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)

let open: jest.SpyInstance
let refresh: jest.SpyInstance
const confirm = jest.spyOn(menus, 'confirm')
const confirmWithText = jest.spyOn(menus, 'confirmWithText')

beforeAll(() => jest.useFakeTimers())
afterAll(() => jest.useRealTimers())

beforeEach(() => {
  jest.resetAllMocks()
  useToasts.setState({ items: [] })
  open = jest.spyOn(router, 'navigate').mockImplementation(() => undefined)
  refresh = jest.spyOn(live, 'refreshViajud').mockImplementation(() => undefined)
})

test('filing and waiving only open the review: nothing is sent from a list', async () => {
  await runCaseAction({ action: 'protocolar', label: '' }, item)
  await runCaseAction({ action: 'protocolar', label: '' }, eprocItem)
  await runCaseAction({ action: 'renunciar', label: '', chave: 'n1' }, item)
  await runCaseAction({ action: 'renunciar', label: '' }, eprocItem)
  await runCaseAction({ action: 'renunciar', label: '', tab: 'intimacoes' }, item)
  expect(open.mock.calls.map(([route]) => [route.pathname, route.params])).toEqual([
    ['/protocolo/projudi', { ids: '12' }],
    ['/protocolo/eproc', { ids: '12' }],
    ['/renuncia/projudi', { id: '12', chave: 'n1' }],
    ['/renuncia/eproc', { id: '12' }],
    ['/processo/[id]', { id: '12', aba: 'intimacoes' }]
  ])
  for (const [name, request] of Object.entries(viajudApi)) {
    if (/Projudi|Eproc/.test(name)) expect(request).not.toHaveBeenCalled()
  }
})

test('generating tells how the case went into the queue', async () => {
  jest
    .mocked(viajudApi.processCases)
    .mockResolvedValue({ enfileirados: [item.numero], bloqueados: [], ignorados: [] })
  await runCaseAction({ action: 'gerar', label: '' }, item, { orientation: 'Citar o art. 5º' })
  expect(viajudApi.processCases).toHaveBeenCalledWith({
    ids: [12],
    modo: 'gerar',
    orientacao: 'Citar o art. 5º'
  })
  expect(toasts()).toEqual(['success: Processo na fila para gerar a peça.'])
  expect(refresh).toHaveBeenCalled()
})

test('someone else took the case first: says who, and shows how it is now', async () => {
  jest.mocked(viajudApi.processCases).mockResolvedValue({
    enfileirados: [],
    bloqueados: [{ numero: item.numero, por: 'Rafael' }],
    ignorados: []
  })
  await runCaseAction({ action: 'gerar', label: '' }, item)
  expect(toasts()).toEqual(['error: O processo está com Rafael.'])

  jest
    .mocked(viajudApi.takeCase)
    .mockRejectedValue(new ApiError('input', 'O responsável mudou.', { status: 409 }))
  await runCaseAction({ action: 'reservar', label: '', owner: null }, item)
  expect(viajudApi.takeCase).toHaveBeenCalledWith(12, null)
  expect(refresh).toHaveBeenCalledTimes(2)
})

test('releasing with a running deadline, taking over and cancelling ask first', async () => {
  confirm.mockResolvedValue(false)
  await runCaseAction({ action: 'liberar', label: '', owner: 7 }, { ...item, prazo_correndo: true })
  await runCaseAction({ action: 'assumir', label: '', owner: 9 }, item)
  await runCaseAction({ action: 'cancelar', label: '' }, item)
  expect(confirm).toHaveBeenCalledTimes(3)
  expect(viajudApi.releaseCase).not.toHaveBeenCalled()
  expect(viajudApi.takeCase).not.toHaveBeenCalled()
  expect(viajudApi.cancelCase).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
})

test('an action without an answer is not repeated: the case is read again', async () => {
  jest
    .mocked(viajudApi.processCases)
    .mockRejectedValue(new ApiError('offline', 'O servidor não respondeu.', { uncertain: true }))
  await runCaseAction({ action: 'gerar', label: '' }, item)
  expect(viajudApi.processCases).toHaveBeenCalledTimes(1)
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('settling writes down what the person saw at the court', async () => {
  const record = { id: 3, renuncia: false } as FilingRecord
  confirmWithText.mockResolvedValue('123456789')
  await settleRecord(item, record, { waiver: false, happened: true })
  expect(viajudApi.settleFiling).toHaveBeenCalledWith(12, 3, { confirmacao: '123456789' })

  confirm.mockResolvedValue(true)
  await settleRecord(item, { id: 4 } as WaiverRecord, { waiver: true, happened: false })
  expect(viajudApi.settleWaiver).toHaveBeenCalledWith(12, 4, { sem_movimento: true })

  confirmWithText.mockResolvedValue(undefined)
  await settleRecord(item, record, { waiver: false, happened: true })
  expect(viajudApi.settleFiling).toHaveBeenCalledTimes(1)
})
