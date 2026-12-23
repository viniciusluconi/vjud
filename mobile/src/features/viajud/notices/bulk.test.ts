import { router } from 'expo-router'

import { ApiError } from '@/api/errors'
import { viajudApi } from '@/api/viajud'
import * as menus from '@/ui/menus'
import { useToasts } from '@/ui/toast'
import { courtCase, readyCase } from '../../../../testes/viajud'
import * as live from '../live'
import { runBulk } from './bulk'
import { openDesk, select, useDesk } from './desk'

jest.mock('@/api/viajud')
jest.mock('@/features/arquivos/files', () => ({ shareBytes: jest.fn() }))

const ME = 7
const free = courtCase(1)
const mine = courtCase(2, { bloqueado_por: ME })
const urgent = courtCase(3, { bloqueado_por: ME, prazo_correndo: true })
const confirm = jest.spyOn(menus, 'confirm')
const toasts = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)
const selected = () => useDesk.getState().selected.size

let refresh: jest.SpyInstance

beforeAll(() => jest.useFakeTimers())
afterAll(() => jest.useRealTimers())

beforeEach(() => {
  Object.values(viajudApi).forEach((request) => jest.mocked(request).mockReset())
  confirm.mockReset()
  refresh = jest.spyOn(live, 'refreshViajud').mockImplementation(() => undefined)
  refresh.mockClear()
  useToasts.setState({ items: [] })
  openDesk('projudi', 'todas')
  select([1, 2, 3])
})

test('one order takes every case, and one answer tells what became of them', async () => {
  jest.mocked(viajudApi.processCases).mockResolvedValue({
    enfileirados: ['a', 'b'],
    bloqueados: [{ numero: 'c', por: 'Rafael' }],
    ignorados: [{ numero: 'd' }]
  })
  await runBulk('gerar', [free, mine], ME)
  expect(viajudApi.processCases).toHaveBeenCalledWith({ ids: [1, 2], modo: 'gerar' })
  expect(toasts()).toEqual([
    'success: 2 processos na fila. 1 com outro usuário. 1 já em andamento.'
  ])
  expect(selected()).toBe(0)
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('reserving only asks for the cases that nobody has', async () => {
  await runBulk('reservar', [free, mine], ME)
  expect(jest.mocked(viajudApi.takeCase).mock.calls).toEqual([[1, null]])
  expect(toasts()).toEqual(['success: 1 de 1 processos reservados para você.'])
})

test('a case someone took first counts as not done, and the others go on', async () => {
  jest
    .mocked(viajudApi.releaseCase)
    .mockRejectedValueOnce(new ApiError('input', 'O responsável mudou.', { status: 409 }))
  await runBulk('liberar', [mine, courtCase(4, { bloqueado_por: ME })], ME)
  expect(viajudApi.releaseCase).toHaveBeenCalledTimes(2)
  expect(toasts()).toEqual(['warning: 1 de 2 processos liberados para a equipe.'])
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('without an answer from the server it stops, says so and shows how the cases are', async () => {
  jest
    .mocked(viajudApi.takeCase)
    .mockResolvedValueOnce(true)
    .mockRejectedValue(new ApiError('timeout', 'O servidor demorou.', { uncertain: true }))
  await runBulk('reservar', [free, courtCase(5), courtCase(6)], ME)
  expect(viajudApi.takeCase).toHaveBeenCalledTimes(2)
  expect(toasts()).toEqual([
    'warning: 1 de 3 processos reservados para você.',
    'error: O servidor demorou. Confira a situação dos processos antes de tentar novamente.'
  ])
  expect(selected()).toBe(3)
  expect(refresh).toHaveBeenCalled()
})

test('fetching the files of a case with a petition asks first: it could no longer be filed', async () => {
  confirm.mockResolvedValue(false)
  await runBulk('coletar', [readyCase(8), readyCase(9), free], ME)
  expect(confirm.mock.calls[0]?.[0].description).toMatch(/^As peças prontas de 2 processos saem/)
  expect(viajudApi.processCases).not.toHaveBeenCalled()

  jest
    .mocked(viajudApi.processCases)
    .mockResolvedValue({ enfileirados: ['1'], bloqueados: [], ignorados: [] })
  await runBulk('gerar', [readyCase(8)], ME)
  await runBulk('coletar', [free], ME)
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(viajudApi.processCases).toHaveBeenCalledTimes(2)
})

test('releasing cases with a running deadline asks first', async () => {
  confirm.mockResolvedValue(false)
  await runBulk('liberar', [mine, urgent], ME)
  expect(confirm.mock.calls[0]?.[0].description).toMatch(/^Em 1 processo o sistema abriu/)
  expect(viajudApi.releaseCase).not.toHaveBeenCalled()
  expect(selected()).toBe(3)

  confirm.mockResolvedValue(true)
  await runBulk('liberar', [mine, urgent], ME)
  expect(viajudApi.releaseCase).toHaveBeenCalledTimes(2)
})

test('filing opens the review with every selected case, and sends nothing', async () => {
  const open = jest.spyOn(router, 'navigate').mockImplementation(() => undefined)
  await runBulk('protocolar', [readyCase(8), free], ME)
  expect(open).toHaveBeenCalledWith({ pathname: '/protocolo/projudi', params: { ids: '8,1' } })
  expect(selected()).toBe(3)
  expect(refresh).not.toHaveBeenCalled()
})

test('a refused order keeps the selection; one without an answer is not repeated', async () => {
  jest
    .mocked(viajudApi.processCases)
    .mockRejectedValueOnce(new ApiError('input', 'Modo inválido.', { status: 400 }))
  await runBulk('coletar', [free], ME)
  expect(toasts()).toEqual(['error: Modo inválido.'])
  expect(selected()).toBe(3)
  expect(refresh).not.toHaveBeenCalled()

  jest
    .mocked(viajudApi.processCases)
    .mockRejectedValueOnce(new ApiError('offline', 'Sem resposta.', { uncertain: true }))
  await runBulk('coletar', [free], ME)
  expect(viajudApi.processCases).toHaveBeenCalledTimes(2)
  expect(toasts()[1]).toMatch(/Confira a situação dos processos/)
  expect(refresh).toHaveBeenCalledTimes(1)
})
