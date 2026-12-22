import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

import type { CurrentAgent } from '@/api/types/account'
import { t, type TextKey } from '@/i18n'
import type { IconName } from '@/icons/Icon'

// Which lists of conversations the person may open, and which one is on the screen.

export type ListKind = 'all' | 'assigned' | 'unassigned' | 'mentioned' | 'team' | 'view'

/** Names a list. A team's and a view's have its id. */
export interface ListRef {
  kind: ListKind
  id?: number
}

export interface ListOption {
  list: ListRef
  name: string
  icon: IconName
  emoji?: string | null
}

const INBOXES: { kind: ListKind; permission: string; name: TextKey; icon: IconName }[] = [
  {
    kind: 'all',
    permission: 'conversations:read_all',
    name: 'globals.messages.all',
    icon: 'layers-outline-rounded'
  },
  {
    kind: 'assigned',
    permission: 'conversations:read_assigned',
    name: 'conversation.myInbox',
    icon: 'inbox-outline-rounded'
  },
  {
    kind: 'unassigned',
    permission: 'conversations:read_unassigned',
    name: 'app.list.unassigned',
    icon: 'person-remove-outline-rounded'
  },
  {
    kind: 'mentioned',
    permission: 'conversations:read',
    name: 'conversation.mentions',
    icon: 'alternate-email-outline-rounded'
  }
]

/** inboxLists gives the lists every office has, those the person may read. */
export const inboxLists = (agent: CurrentAgent | null): ListOption[] =>
  INBOXES.filter(({ permission }) => agent?.permissions.includes(permission)).map(
    ({ kind, name, icon }) => ({ list: { kind }, name: t(name), icon })
  )

/** teamLists gives what waits for each of the person's teams, still without an agent. */
export const teamLists = (agent: CurrentAgent | null): ListOption[] =>
  agent?.permissions.includes('conversations:read_team_inbox')
    ? agent.teams.map(({ id, name, emoji }) => ({
        list: { kind: 'team', id },
        name,
        icon: 'group-outline-rounded',
        emoji
      }))
    : []

export const isSameList = (a: ListRef, b: ListRef) => a.kind === b.kind && a.id === b.id

// ---------------------------------------------------------------- the choice

interface ListChoice {
  /** Null until the person chooses: then it is the first they may read. */
  list: ListRef | null
  /** Shows only the conversations of this inbox. */
  inbox: number | null
  /** The inbox of the last time has already been read from the phone. */
  ready: boolean
}

const NOTHING: ListChoice = { list: null, inbox: null, ready: false }
const INBOX_KEY = 'vjud.conversas.caixa'

export const useListChoice = create<ListChoice>(() => NOTHING)

export const chooseList = (list: ListRef | null) => useListChoice.setState({ list })

/** chooseInbox filters the lists by an inbox. As in the web, the choice stays for the next time. */
export function chooseInbox(inbox: number | null) {
  useListChoice.setState({ inbox })
  const saved = inbox
    ? AsyncStorage.setItem(INBOX_KEY, String(inbox))
    : AsyncStorage.removeItem(INBOX_KEY)
  void saved.catch(() => undefined)
}

export async function restoreInbox() {
  const saved = await AsyncStorage.getItem(INBOX_KEY).catch(() => null)
  useListChoice.setState({ inbox: Number(saved) || null, ready: true })
}

export function forgetChoice() {
  chooseInbox(null)
  useListChoice.setState(NOTHING)
}

export interface OpenList {
  list: ListRef
  inbox: number | null
}

/** openList is what the screen shows: the list chosen, while the person may read it, or their first. */
export function openList(
  agent: CurrentAgent | null,
  { list: chosen, inbox }: Pick<ListChoice, 'list' | 'inbox'>
): OpenList | null {
  const lists = [...inboxLists(agent), ...teamLists(agent)].map((option) => option.list)
  const canReadViews = agent?.permissions.includes('conversations:read')
  const allowed =
    chosen &&
    (chosen.kind === 'view' ? canReadViews : lists.some((list) => isSameList(list, chosen)))
  const list = allowed ? chosen : lists[0]
  // The server does not filter a view by inbox: the view has its own filters.
  return list ? { list, inbox: list.kind === 'view' ? null : inbox } : null
}
