import { normalizeServer } from './config'

test.each([
  ['vjud.exemplo.com', 'https://vjud.exemplo.com'],
  ['  https://Vjud.Exemplo.com/  ', 'https://vjud.exemplo.com'],
  ['https://vjud.exemplo.com/viajud/inicio?x=1', 'https://vjud.exemplo.com'],
  ['vjud.exemplo.com:8443', 'https://vjud.exemplo.com:8443']
])('understands %s', (typed, address) => {
  expect(normalizeServer(typed)).toBe(address)
})

test.each([
  ['', 'nothing'],
  ['http://vjud.exemplo.com', 'without https'],
  ['http://localhost:9000', 'this very phone, outside a test build'],
  ['ftp://vjud.exemplo.com', 'another protocol'],
  ['meu escritório', 'not an address'],
  ['localhost', 'a name without a domain'],
  ['https://-x.com', 'a broken name']
])('refuses %p: %s', (typed) => {
  expect(normalizeServer(typed)).toBeNull()
})
