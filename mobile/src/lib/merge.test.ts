import { merge } from './merge'

test('joins what came with what is known', () => {
  const known = {
    uuid: 'a',
    unread: 3,
    tags: ['Cobrança'],
    contact: { first_name: 'Marina', phone: '11' }
  }
  expect(merge(known, { tags: [], contact: { first_name: 'Marina S.' }, assignee: null })).toEqual({
    uuid: 'a',
    unread: 3,
    tags: [],
    contact: { first_name: 'Marina S.', phone: '11' },
    assignee: null
  })
  expect(known.tags).toEqual(['Cobrança'])
})
