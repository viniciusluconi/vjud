import { notifyManager } from '@tanstack/react-query'
import { create } from 'zustand'

import { queryClient } from '@/api/queries'
import type {
  ConversationListItem,
  ConversationPinState,
  ConversationReadState,
  PushedConversation
} from '@/api/types/atendimento'
import { events, type ConnectionEvents, type ServerEvents } from '@/realtime/events'
import { followList } from '@/realtime/socket'
import { onSignOut } from '@/session'
import { useSession } from '@/session/store'
import { forgetOpened, rememberOpened, restoreRecents } from '../busca/recents'
import { conversationKeys, findRow, patchConversation } from '../queries'
import {
  askLastMessages,
  contactSaw,
  updateLastMessage,
  watchLastMessages,
  type MessageChange
} from './lastMessages'
import { enters, listKey, openListOf, rowsOf, withRows, type ListData } from './listData'
import { forgetChoice, openList, restoreInbox, useListChoice, type OpenList } from './lists'

// What the server tells about the conversations, put in every list that is loaded.

/** What arrives together is shown together. */
const BURST = 100
const FOLLOW_DELAY = 300
/** The server follows no more conversations than this. */
const MAX_FOLLOWED = 500
/** The server stops counting there. */
const MAX_UNREAD = 10
const TYPING_TIME = 5000

// ---------------------------------------------------------------- the lists

function forEachList(change: (data: ListData, open: OpenList) => ListData) {
  const lists = queryClient.getQueriesData<ListData>({ queryKey: conversationKeys.lists })
  for (const [key, data] of lists) {
    const changed = data && change(data, openListOf(key))
    if (changed !== data) queryClient.setQueryData(key, changed)
  }
}

/** place updates a conversation where it is known, and puts it in the lists it now belongs to. */
function place(conversation: PushedConversation) {
  const { uuid } = conversation
  patchConversation(uuid, conversation as Parameters<typeof patchConversation>[1])
  const row: ConversationListItem = {
    // The server leaves out what belongs to each person.
    unread_message_count: 0,
    mentioned_message_uuid: null,
    pinned: false,
    ...findRow(uuid),
    ...conversation
  }
  forEachList((data, open) => {
    const rows = rowsOf(data)
    const known = rows.some((item) => item.uuid === uuid)
    return known || !enters(row, open) ? data : withRows(data, [row, ...rows])
  })
  // The event does not say how far its last message got, nor what file it has.
  if (findRow(uuid)) askLastMessages([uuid])
}

export function removeConversation(uuid: string) {
  forgetOpened(uuid)
  forEachList((data) => {
    const rows = rowsOf(data)
    const rest = rows.filter((row) => row.uuid !== uuid)
    return rest.length === rows.length ? data : withRows(data, rest)
  })
}

// ---------------------------------------------------------------- read and not read

const readStates = new Map<string, ConversationReadState>()

/** applyRead shows what the person has read, here or on another device. An older answer changes nothing. */
export function applyRead(state: ConversationReadState) {
  const { conversation_uuid: uuid, last_seen_at: seenAt, read_version: version } = state
  const before = readStates.get(uuid)
  if (before && version <= before.read_version) return
  readStates.set(uuid, state)
  const row = findRow(uuid)
  if (!row) return
  if (state.is_unread) {
    patchConversation(uuid, { unread_message_count: Math.max(1, row.unread_message_count) })
  } else if (row.last_message_at && Date.parse(row.last_message_at) <= Date.parse(seenAt)) {
    patchConversation(uuid, { unread_message_count: 0 })
  }
}

interface NewMessage {
  conversation_uuid: string
  created_at: string
  sender_type: 'agent' | 'contact'
  sender_id: number
  conversation: PushedConversation
}

function countUnread({ conversation_uuid: uuid, created_at: at, ...message }: NewMessage) {
  const mine =
    message.sender_type === 'agent' && message.sender_id === useSession.getState().agent?.id
  const seenAt = readStates.get(uuid)?.last_seen_at
  const row = findRow(uuid)
  if (mine || !row || (seenAt && Date.parse(at) <= Date.parse(seenAt))) return
  patchConversation(uuid, {
    unread_message_count: Math.min(row.unread_message_count + 1, MAX_UNREAD)
  })
}

// ---------------------------------------------------------------- typing

/** Conversations whose contact is writing now. */
export const useTyping = create<{ typing: Record<string, boolean> }>(() => ({ typing: {} }))

const typingTimers = new Map<string, ReturnType<typeof setTimeout>>()

function setTyping(uuid: string, isTyping: boolean) {
  clearTimeout(typingTimers.get(uuid))
  typingTimers.delete(uuid)
  // Who stops without saying so stops anyway.
  if (isTyping)
    typingTimers.set(
      uuid,
      setTimeout(() => setTyping(uuid, false), TYPING_TIME)
    )
  useTyping.setState(({ typing: { [uuid]: _, ...others } }) => ({
    typing: isTyping ? { ...others, [uuid]: true } : others
  }))
}

// ---------------------------------------------------------------- service

type AllEvents = ServerEvents & ConnectionEvents

function listen<Name extends keyof AllEvents>(name: Name, handle: (data: AllEvents[Name]) => void) {
  events.on(name, handle)
  return () => events.off(name, handle)
}

/**
 * watchConversations keeps the lists of conversations up to date while the person is signed in. What belongs
 * to the open conversation is followed by its own screen.
 */
export function watchConversations() {
  void restoreInbox()
  void restoreRecents()

  let waiting: (() => void)[] = []
  let flushing: ReturnType<typeof setTimeout> | undefined
  const soon = (change: () => void) => {
    waiting.push(change)
    flushing ??= setTimeout(() => {
      flushing = undefined
      const changes = waiting
      waiting = []
      notifyManager.batch(() => changes.forEach((apply) => apply()))
    }, BURST)
  }

  let followed = ''
  let following: ReturnType<typeof setTimeout> | undefined
  const follow = () => {
    following ??= setTimeout(() => {
      following = undefined
      const open = openList(useSession.getState().agent, useListChoice.getState())
      const rows = open ? rowsOf(queryClient.getQueryData<ListData>(listKey(open))) : []
      const uuids = rows.slice(0, MAX_FOLLOWED).map((row) => row.uuid)
      const now = [...uuids].sort().join()
      if (now === followed) return
      followed = now
      followList(uuids)
    }, FOLLOW_DELAY)
  }

  const stops = [
    watchLastMessages(),
    listen('new_message', (data) =>
      soon(() => {
        const message = data as unknown as NewMessage
        place(message.conversation)
        countUnread(message)
      })
    ),
    listen('message_update', (data) =>
      soon(() => updateLastMessage(data as unknown as MessageChange))
    ),
    listen('new_conversation', (data) => soon(() => place(data as unknown as PushedConversation))),
    listen('conversation_update', ({ uuid, ...change }) =>
      soon(() => {
        patchConversation(uuid as string, change)
        if (change.contact_last_seen_at)
          contactSaw(uuid as string, change.contact_last_seen_at as string)
      })
    ),
    listen('conversation_read', (data) =>
      soon(() => applyRead(data as unknown as ConversationReadState))
    ),
    listen('conversation_pin', (data) =>
      soon(() => {
        const { conversation_uuid: uuid, pinned } = data as unknown as ConversationPinState
        patchConversation(uuid, { pinned })
      })
    ),
    listen('conversation_deleted', ({ uuid }) => soon(() => removeConversation(uuid))),
    listen('typing', ({ conversation_uuid: uuid, is_typing: isTyping }) =>
      setTyping(uuid, isTyping)
    ),
    listen('new_notification', ({ notification_type: type }) => {
      if (type === 'mention')
        void queryClient.invalidateQueries({ queryKey: [...conversationKeys.lists, 'mentioned'] })
    }),
    listen('reconnected', () => {
      void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
    }),
    queryClient.getQueryCache().subscribe(({ type, query }) => {
      const [kind, uuid, part] = query.queryKey
      if (type === 'updated' && kind === conversationKeys.lists[0]) follow()
      // From a list, a notification or a link: whoever reads the messages has the conversation open.
      if (type === 'observerAdded' && kind === conversationKeys.opened[0] && part === 'mensagens')
        rememberOpened(uuid as string)
    }),
    useListChoice.subscribe(follow)
  ]
  return () => {
    stops.forEach((stop) => stop())
    clearTimeout(flushing)
    clearTimeout(following)
    typingTimers.forEach((timer) => clearTimeout(timer))
    typingTimers.clear()
    useTyping.setState({ typing: {} })
    readStates.clear()
  }
}

onSignOut(forgetChoice)
