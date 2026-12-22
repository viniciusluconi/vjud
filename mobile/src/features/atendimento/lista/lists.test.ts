import AsyncStorage from '@react-native-async-storage/async-storage'

import type { CurrentAgent } from '@/api/types/account'
import {
  chooseInbox,
  forgetChoice,
  inboxLists,
  openList,
  restoreInbox,
  teamLists,
  useListChoice
} from './lists'

const agent = (...permissions: string[]) =>
  ({
    permissions,
    teams: [
      { id: 1, name: 'Cível', emoji: null },
      { id: 2, name: 'Cobrança', emoji: '💰' }
    ]
  }) as unknown as CurrentAgent

const nothingChosen = { list: null, inbox: null }

test('offers only the lists the person may read', () => {
  const lists = inboxLists(agent('conversations:read', 'conversations:read_assigned'))
  expect(lists.map((option) => option.name)).toEqual(['Minha caixa de entrada', 'Menções'])
  expect(teamLists(agent('conversations:read'))).toEqual([])
  expect(teamLists(agent('conversations:read_team_inbox')).map((option) => option.name)).toEqual([
    'Cível',
    'Cobrança'
  ])
})

test('starts on every conversation, or on the first list that may be read', () => {
  const first = (...permissions: string[]) => openList(agent(...permissions), nothingChosen)?.list
  expect(first('conversations:read', 'conversations:read_all')).toEqual({ kind: 'all' })
  expect(first('conversations:read', 'conversations:read_unassigned')).toEqual({
    kind: 'unassigned'
  })
  expect(first('conversations:read_team_inbox')).toEqual({ kind: 'team', id: 1 })
  expect(first('viajud:read')).toBeUndefined()
})

test('leaves a list the person may no longer read', () => {
  const chosen = { list: { kind: 'all' as const }, inbox: null }
  expect(openList(agent('conversations:read_assigned'), chosen)?.list).toEqual({ kind: 'assigned' })
  const view = { list: { kind: 'view' as const, id: 4 }, inbox: null }
  expect(openList(agent('conversations:read_assigned'), view)?.list).toEqual({ kind: 'assigned' })
  const team = { list: { kind: 'team' as const, id: 9 }, inbox: null }
  expect(openList(agent('conversations:read_team_inbox'), team)?.list).toEqual({
    kind: 'team',
    id: 1
  })
})

test('a view is not filtered by inbox, which the server would ignore', () => {
  const someone = agent('conversations:read', 'conversations:read_all')
  expect(openList(someone, { list: { kind: 'view', id: 4 }, inbox: 3 })?.inbox).toBeNull()
  expect(openList(someone, { list: { kind: 'all' }, inbox: 3 })?.inbox).toBe(3)
})

test('the inbox chosen stays for the next time, and leaves with the person', async () => {
  chooseInbox(3)
  useListChoice.setState({ inbox: null, ready: false })
  await restoreInbox()
  expect(useListChoice.getState()).toMatchObject({ inbox: 3, ready: true })
  forgetChoice()
  expect(await AsyncStorage.getAllKeys()).toEqual([])
  await restoreInbox()
  expect(useListChoice.getState().inbox).toBeNull()
})
