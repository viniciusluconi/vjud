import { dayName, listTime, relativeTime } from './dates'

const now = new Date(2026, 11, 2, 14, 5)

test.each([
  [new Date(2026, 11, 2, 9, 7), '09:07'],
  [new Date(2026, 11, 1, 23, 59), 'Ontem'],
  [new Date(2026, 10, 27, 12), 'sexta-feira'],
  [new Date(2026, 10, 25, 12), '25/11/2026']
])('a row of %s says %s', (date, text) => {
  expect(listTime(date, now)).toBe(text)
})

test('a day of the thread has a name', () => {
  expect(dayName(now, now)).toBe('Hoje')
  expect(dayName(new Date(2026, 10, 27, 12), now)).toBe('Sexta-feira')
  expect(dayName(new Date(2026, 4, 2, 12), now)).toBe('sáb., 2 de mai.')
  expect(dayName(new Date(2025, 11, 5, 12), now)).toBe('sex., 5 de dez. de 2025')
})

test.each([
  [30, 'agora'],
  [5 * 60, '5min'],
  [3 * 3600, '3h'],
  [2 * 86400, '2d'],
  [40 * 86400, '1 mês'],
  [800 * 86400, '2 anos']
])('%s seconds ago is %s', (seconds, text) => {
  expect(relativeTime(new Date(now.getTime() - seconds * 1000), now)).toBe(text)
})
