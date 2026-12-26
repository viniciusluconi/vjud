import type { CurrentAgent } from '@/api/types/account'
import {
  chooseInbox,
  forgetChoice,
  inboxLists,
  mayRead,
  openList,
  restoreInbox,
  teamLists,
  useListChoice,
  type ListOption
} from './lists'

const agent = (...permissions: string[]) =>
  ({
    id: 7,
    permissions,
    teams: [
      { id: 1, name: 'Cível', emoji: null },
      { id: 2, name: 'Cobrança', emoji: '💰' }
    ]
  }) as unknown as CurrentAgent

const nothingChosen = { list: null, inbox: null }

test('offers only the lists the person may read, written shorter than they are read aloud', () => {
  const names = (lists: ListOption[]) => lists.map(({ short, name }) => [short, name])
  expect(names(inboxLists(agent('conversations:read', 'conversations:read_assigned')))).toEqual([
    ['Tudo', 'Tudo'],
    ['Não lidas', 'Não lidas'],
    ['Favoritas', 'Favoritas'],
    ['Minhas', 'Minha caixa de entrada'],
    ['Menções', 'Menções'],
    ['Arquivadas', 'Arquivadas']
  ])
  expect(teamLists(agent('conversations:read'))).toEqual([])
  expect(names(teamLists(agent('conversations:read_team_inbox')))).toEqual([
    ['Cível', 'Equipe: Cível'],
    ['💰 Cobrança', 'Equipe: Cobrança']
  ])
})

test('starts on everything the person may read, or on the first list of theirs', () => {
  const first = (...permissions: string[]) => openList(agent(...permissions), nothingChosen)?.list
  expect(first('conversations:read', 'conversations:read_assigned')).toEqual({ kind: 'all' })
  expect(first('conversations:read_unassigned')).toEqual({ kind: 'unassigned' })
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

test('who takes care of a conversation decides who may read it', () => {
  const [mine, theirs, free] = [
    { assigned_user_id: 7, assigned_team_id: null },
    { assigned_user_id: 8, assigned_team_id: null },
    { assigned_user_id: null, assigned_team_id: null }
  ]
  const [ofTeam, takenInTeam, ofOtherTeam] = [
    { assigned_user_id: null, assigned_team_id: 2 },
    { assigned_user_id: 8, assigned_team_id: 2 },
    { assigned_user_id: null, assigned_team_id: 9 }
  ]
  const read = (which: string) =>
    [mine, theirs, free, ofTeam, takenInTeam, ofOtherTeam].filter((conversation) =>
      mayRead(agent('conversations:read', `conversations:read_${which}`), conversation)
    )
  expect(read('all')).toHaveLength(6)
  expect(read('assigned')).toEqual([mine])
  expect(read('unassigned')).toEqual([free])
  expect(read('team_inbox')).toEqual([ofTeam])
  expect(read('team_all')).toEqual([ofTeam, takenInTeam])
})

test('the inbox chosen stays for the next time, and everything else for no one', async () => {
  chooseInbox(3)
  useListChoice.setState({ inbox: null, ready: false })
  await restoreInbox()
  expect(useListChoice.getState()).toMatchObject({ inbox: 3, ready: true })
  forgetChoice()
  expect(useListChoice.getState()).toEqual({ list: null, inbox: null, ready: false })
})
