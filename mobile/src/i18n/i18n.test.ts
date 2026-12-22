import web from '@web/textos'

import { t } from '.'
import app from './app.pt-BR.json'
import { compileText, formatText } from './format'

const format = (message: string, params?: Parameters<typeof formatText>[1], count?: number) =>
  formatText(compileText(message), params, count)

test('fills the names', () => {
  expect(
    format('{advice} · prazo estimado {date}', { advice: 'Recorrer', date: '10/01/2027' })
  ).toBe('Recorrer · prazo estimado 10/01/2027')
  expect(format('Olá, {name}', {})).toBe('Olá, ')
})

test('keeps the literals', () => {
  expect(format("suporte{'@'}exemplo.com")).toBe('suporte@exemplo.com')
  expect(format("Use {'|'} ou {'{{1}}'}.")).toBe('Use | ou {{1}}.')
})

test('chooses the plural as the web does', () => {
  const two = '{count} prazo | {count} prazos'
  expect([0, 1, 2].map((count) => format(two, {}, count))).toEqual([
    '0 prazos',
    '1 prazo',
    '2 prazos'
  ])
  const three = 'nenhum prazo | {count} prazo | {count} prazos'
  expect([0, 1, 7].map((count) => format(three, {}, count))).toEqual([
    'nenhum prazo',
    '1 prazo',
    '7 prazos'
  ])
  expect(format('Contato | Contatos')).toBe('Contato')
})

test('reads the web texts', () => {
  expect(t('viajud.nav.home')).toBe(web['viajud.nav.home'])
  expect(t('globals.terms.contact', 2)).toBe('Contatos')
})

test('the app only adds texts the web does not have', () => {
  expect(Object.keys(app).filter((key) => key in web)).toEqual([])
})
