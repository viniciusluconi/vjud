import fs from 'fs'
import path from 'path'

import { countries, flagOf, formatPhone } from './phone'

test('knows the countries the server accepts, with Brazil first', () => {
  // When this fails: run `node scripts/gerar-paises.js`.
  const file = path.join(__dirname, '../../../internal/countries/countries.json')
  const server: { iso_2: string; calling_code: string }[] = JSON.parse(
    fs.readFileSync(file, 'utf8')
  )
  const codes = (list: { iso: string; code: string }[]) =>
    list.map(({ iso, code }) => `${iso} ${code}`).sort()
  expect(codes([...countries])).toEqual(
    codes(server.map((item) => ({ iso: item.iso_2, code: item.calling_code })))
  )
  expect(countries[0]).toEqual({ iso: 'BR', code: '+55', name: 'Brasil' })
  expect(flagOf('BR')).toBe('🇧🇷')
})

test('groups Brazilian numbers as WhatsApp does', () => {
  expect(formatPhone('11912345678', 'BR')).toBe('+55 11 91234 5678')
  expect(formatPhone('1134567890', 'BR')).toBe('+55 11 3456 7890')
  expect(formatPhone('5511912345678')).toBe('+55 11 91234 5678')
  expect(formatPhone('+55 (11) 91234-5678', 'BR')).toBe('+55 11 91234 5678')
  expect(formatPhone('5511912345678', 'BR')).toBe('+55 11 91234 5678')
})

test('leaves other countries without groups and what it cannot read as it is', () => {
  expect(formatPhone('912345678', 'PT')).toBe('+351 912345678')
  expect(formatPhone('+351912345678')).toBe('+351 912345678')
  expect(formatPhone('1234')).toBe('1234')
  expect(formatPhone(null)).toBe('')
})
