import { countFilters, filtersParam, NO_FILTERS, UNASSIGNED } from './filters'

const sent = (filters: Partial<typeof NO_FILTERS>) =>
  JSON.parse(filtersParam({ ...NO_FILTERS, ...filters }) ?? '[]')

test('nothing chosen sends no filter', () => {
  expect(filtersParam(NO_FILTERS)).toBeUndefined()
  expect(countFilters(NO_FILTERS)).toBe(0)
})

test('writes the filters as the web does', () => {
  expect(
    sent({
      assignee: UNASSIGNED,
      team: 9,
      tags: [2, 5],
      from: '2026-01-01',
      until: '2026-01-31'
    })
  ).toEqual([
    { model: 'conversations', field: 'assigned_user_id', operator: 'not set', value: '' },
    { model: 'conversations', field: 'assigned_team_id', operator: 'equals', value: '9' },
    { model: 'conversations', field: 'tags', operator: 'contains', value: '[2,5]' },
    {
      model: 'conversations',
      field: 'created_at',
      operator: 'between',
      value: '2026-01-01,2026-01-31'
    }
  ])
})

test('one date alone leaves the other end open, and swapped dates still find something', () => {
  expect(sent({ from: '2026-12-01' })[0].value).toBe('2026-12-01,2999-12-31')
  expect(sent({ until: '2026-12-01' })[0].value).toBe('1900-01-01,2026-12-01')
  expect(sent({ from: '2026-12-31', until: '2026-12-01' })[0].value).toBe('2026-12-01,2026-12-31')
})

test('counts the two dates as one filter', () => {
  expect(countFilters({ ...NO_FILTERS, inbox: 3, from: '2026-12-01', until: '2026-12-31' })).toBe(2)
  expect(countFilters({ ...NO_FILTERS, tags: [1, 2] })).toBe(1)
})
