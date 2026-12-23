import fs from 'fs'
import path from 'path'

import web from '@web/textos'

import { t } from '.'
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

test('a text exists once: in the web, or in one file of the app', () => {
  const folder = path.join(__dirname, 'textos')
  const own = fs
    .readdirSync(folder)
    .flatMap((file) =>
      Object.entries<string>(JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')))
    )
  const keys = own.map(([key]) => key)
  const texts = own.map(([, text]) => text)
  expect(keys.filter((key) => key in web)).toEqual([])
  expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([])
  expect(keys.filter((key) => t(key as Parameters<typeof t>[0]) === key)).toEqual([])
  expect(texts.filter((text, index) => texts.indexOf(text) !== index)).toEqual([])
  // The web has these words for something else: letting a contact write again, and a key of the keyboard.
  const others = ['app.lock.unlock', 'app.swipe.delete', 'app.filter.until']
  const webTexts = new Set<string>(Object.values(web))
  expect(own.filter(([key, text]) => webTexts.has(text) && !others.includes(key))).toEqual([])
})
