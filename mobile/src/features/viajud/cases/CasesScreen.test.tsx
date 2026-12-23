import { act, fireEvent, screen, waitFor } from '@testing-library/react-native'

import type { CaseRow, CasesPage } from '@/api/types/viajud'
import { renderUi, signInAs } from '../../../../testes/render'
import { openWith, router } from '../../../../testes/router'
import { Refusal, serve, type Asked } from '../../../../testes/server'
import { COURTS } from '../../../../testes/viajud'
import { CasesScreen } from './CasesScreen'

jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))
jest.mock('@/features/avisos/Bell', () => ({ Bell: () => null }))

const CASES = 'GET /api/v1/viajud/processos'
const STATE = 'GET /api/v1/viajud/estado'

const row = (id: number, fields: Partial<CaseRow> = {}): CaseRow => ({
  id,
  numero: `00012${String(id).padStart(2, '0')}-00.2026.8.16.0999`,
  sistema: 'projudi',
  sistema_nome: 'Projudi (TJPR)',
  autor: 'Móveis Exemplo Ltda',
  reu: 'José Exemplo',
  classe: 'EXECUÇÃO DE TÍTULO EXTRAJUDICIAL',
  juizo: 'JUÍZO DA 2ª VARA CÍVEL DE CIDADE EXEMPLO',
  ultimo_evento: 'PROFERIDO DESPACHO',
  ultimo_evento_data: '14/12/2026',
  versao: 0,
  na_lista: true,
  status: 'nova',
  origem: 'lista',
  atualizado_em: null,
  ...fields
})

const page = (processos: CaseRow[], fields: Partial<CasesPage> = {}): CasesPage => ({
  processos,
  total: processos.length,
  pagina: 1,
  paginas: 1,
  por_pagina: 30,
  contagem: { todos: processos.length, na_lista: 1, fora: 0, pecas: 0 },
  ...fields
})

let asked: Asked[]
const queries = () => asked.filter(({ what }) => what === CASES).map(({ query }) => query)
const numbers = () => screen.queryAllByText(/^00012\d\d-/).map(({ props }) => props.children)

async function open(answer: unknown, permissions = ['viajud:read', 'viajud:write']) {
  openWith()
  signInAs(permissions)
  asked = serve({ [STATE]: { robo: true, sistemas: COURTS }, [CASES]: answer })
  await renderUi(<CasesScreen />)
}

test('each case says who, where and what happened last', async () => {
  await open(
    page([row(5, { versao: 3 }), row(6, { origem: 'cadastro', na_lista: false, reu: '' })])
  )
  expect(await screen.findByText('0001205-00.2026.8.16.0999')).toBeVisible()
  expect(screen.getByText('Projudi (TJPR) · petição v3')).toBeVisible()
  expect(screen.getByText('Projudi (TJPR) · cadastrado pelo número')).toBeVisible()
  expect(screen.getByText('Móveis Exemplo Ltda × José Exemplo')).toBeVisible()
  expect(screen.getByText('Móveis Exemplo Ltda')).toBeVisible()
  await waitFor(() =>
    expect(
      screen.getAllByText('Execução de Título Extrajudicial · 2ª Vara Cível de Cidade Exemplo/PR')
    ).toHaveLength(2)
  )
  expect(screen.getAllByText('14/12/2026 · PROFERIDO DESPACHO')).toHaveLength(2)
  await fireEvent.press(screen.getByText('0001205-00.2026.8.16.0999'))
  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/processo/[id]',
    params: { id: '5', aba: undefined }
  })
})

test('registering a case is only for who may write', async () => {
  await open(page([row(5)]))
  await fireEvent.press(await screen.findByRole('button', { name: 'Cadastrar' }))
  expect(router.navigate).toHaveBeenCalledWith('/cadastrar-processo')
  await screen.unmount()
  await open(page([row(5)]), ['viajud:read'])
  await screen.findByText('0001205-00.2026.8.16.0999')
  expect(screen.queryByRole('button', { name: 'Cadastrar' })).toBeNull()
})

test('the search waits for the typing to stop, and the cases stay until the answer comes', async () => {
  let answer: (value: CasesPage) => void = () => undefined
  await open(({ query }: Asked) =>
    query.q ? new Promise<CasesPage>((resolve) => (answer = resolve)) : page([row(5), row(6)])
  )
  await screen.findByText('0001205-00.2026.8.16.0999')
  const field = screen.getByLabelText('Buscar por número, parte, juízo ou texto dos autos')
  await fireEvent.changeText(field, ' mó')
  await fireEvent.changeText(field, ' móveis ')
  await waitFor(() => expect(queries()).toHaveLength(2))
  expect(queries()[1]).toEqual({ q: 'móveis', filtro: 'todos', pagina: '1' })
  expect(numbers()).toHaveLength(2)
  await act(async () => answer(page([row(6)])))
  await waitFor(() => expect(numbers()).toEqual(['0001206-00.2026.8.16.0999']))
})

test('each filter shows how many cases it has, zero included', async () => {
  await open(({ query }: Asked) => (query.filtro === 'fora' ? page([]) : page([row(5)])))
  await screen.findByText('0001205-00.2026.8.16.0999')
  expect(screen.getAllByText('0')).toHaveLength(2)
  await fireEvent.press(screen.getByRole('button', { name: 'Fora da lista, 0' }))
  expect(await screen.findByText('Nenhum processo encontrado')).toBeVisible()
  expect(queries().at(-1)).toMatchObject({ filtro: 'fora', pagina: '1' })
})

test('an office without cases is told how they come in', async () => {
  await open(page([]))
  expect(await screen.findByText('Nenhum processo cadastrado')).toBeVisible()
  expect(screen.getByText(/^Os processos entram pela lista de intimações/)).toBeVisible()
})

test('the next page comes at the end of the list, without repeating a case that moved', async () => {
  const pages: Record<string, CasesPage> = {
    '1': page([row(1), row(2)], { paginas: 2, total: 4 }),
    '2': page([row(2), row(3)], { paginas: 2, total: 4, pagina: 2 })
  }
  await open(({ query }: Asked) => pages[query.pagina!])
  await screen.findByText('0001201-00.2026.8.16.0999')
  await fireEvent(screen.getByTestId('processos'), 'endReached')
  await waitFor(() => expect(numbers()).toHaveLength(3))
  await fireEvent(screen.getByTestId('processos'), 'endReached')
  expect(queries().map(({ pagina }) => pagina)).toEqual(['1', '2'])
})

test('a list that cannot be read says why, and tries again', async () => {
  let down = true
  await open(() => {
    if (down) throw new Refusal(500, 'Não foi possível acessar os dados do Viajud. Tente de novo.')
    return page([row(5)])
  })
  expect(await screen.findByText(/^Não foi possível acessar os dados/)).toBeVisible()
  down = false
  await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }))
  expect(await screen.findByText('0001205-00.2026.8.16.0999')).toBeVisible()
})
