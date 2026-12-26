import { useIsFocused } from 'expo-router'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { ConversationReadState, Message } from '@/api/types/atendimento'
import { merge } from '@/lib/merge'
import { events, type ServerEvents } from '@/realtime/events'
import { followConversation } from '@/realtime/socket'
import { useLock } from '@/session/lock'
import { conversationQuery } from '../queries'
import { leaveFront, setInFront } from './inFront'
import { findMessage, readMessage, receiveUpdate, refreshThread } from './messages'

// What keeps the open conversation up to date by itself, and what tells the server that it was read.

// The contact's side says it is writing every 3 seconds, and may leave without saying that it stopped.
const TYPING_MS = 5000

const patchDetail = (uuid: string, change: unknown) =>
  queryClient.setQueryData(
    conversationQuery(uuid).queryKey,
    (known) => known && merge(known, change)
  )

// The server follows one conversation per phone.
let followed: string | null = null

function follow(uuid: string | null) {
  followed = uuid
  followConversation(uuid)
}

/** useLive keeps the conversation up to date while its screen exists. */
export function useLive(uuid: string) {
  const focused = useIsFocused()
  const [typing, setTyping] = useState(false)
  const [deleted, setDeleted] = useState(false)

  // Another conversation may have been opened over this one, and took its place.
  useEffect(() => {
    if (focused && followed !== uuid) follow(uuid)
  }, [focused, uuid])
  useEffect(
    () => () => {
      if (followed === uuid) follow(null)
    },
    [uuid]
  )
  // Its notices are only told by itself while it is seen.
  const inSight = useInSight()
  useEffect(() => {
    if (!inSight) return
    setInFront(uuid)
    return () => leaveFront(uuid)
  }, [inSight, uuid])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const stopTyping = () => {
      clearTimeout(timer)
      setTyping(false)
    }

    const handlers: Partial<{ [Name in keyof ServerEvents]: (data: ServerEvents[Name]) => void }> =
      {
        new_message: ({ conversation_uuid: conversation, uuid: message, ...data }) => {
          if (conversation !== uuid) return
          patchDetail(uuid, data.conversation)
          if (data.type === 'incoming') stopTyping()
          if (findMessage(uuid, String(message))) return
          readMessage(uuid, String(message)).catch(() => refreshThread(uuid))
        },
        message_update: ({ conversation_uuid: conversation, uuid: message, ...fields }) => {
          if (conversation === uuid)
            receiveUpdate(uuid, String(message), fields as Partial<Message>)
        },
        conversation_update: (data) => {
          if (data.uuid === uuid) patchDetail(uuid, data)
        },
        // Also what says that the agent or the team changed.
        new_conversation: (data) => {
          if (data.uuid === uuid) patchDetail(uuid, data)
        },
        contact_update: ({ contact_id: contact, ...fields }) => {
          const known = queryClient.getQueryData(conversationQuery(uuid).queryKey)
          if (known?.contact_id === contact) patchDetail(uuid, { contact: fields })
        },
        typing: ({ conversation_uuid: conversation, is_typing: isTyping }) => {
          if (conversation !== uuid) return
          stopTyping()
          if (!isTyping) return
          setTyping(true)
          timer = setTimeout(stopTyping, TYPING_MS)
        },
        conversation_deleted: (data) => {
          if (data.uuid === uuid) setDeleted(true)
        }
      }
    const onReconnected = () => {
      void refreshThread(uuid)
      void queryClient.invalidateQueries({ queryKey: conversationQuery(uuid).queryKey })
    }

    const names = Object.keys(handlers) as (keyof ServerEvents)[]
    names.forEach((name) => events.on(name, handlers[name] as never))
    events.on('reconnected', onReconnected)
    return () => {
      clearTimeout(timer)
      names.forEach((name) => events.off(name, handlers[name] as never))
      events.off('reconnected', onReconnected)
    }
  }, [uuid])

  return { typing, deleted }
}

function watchApp(onChange: () => void) {
  const subscription = AppState.addEventListener('change', onChange)
  return () => subscription.remove()
}
const isActive = () => AppState.currentState === 'active'

/** useInSight tells whether the person has the screen before their eyes: open, and the app in front and unlocked. */
export function useInSight() {
  const focused = useIsFocused()
  const active = useSyncExternalStore(watchApp, isActive)
  const locked = useLock((state) => state.locked)
  return focused && active && !locked
}

/**
 * useReadMark says that the conversation was read up to its last message, once the person really has its end before
 * their eyes. On WhatsApp the contact sees it.
 */
export function useReadMark({
  conversation,
  newest,
  endVisible
}: {
  conversation: string
  /** The last message, once nothing newer is on its way. */
  newest: string | undefined
  endVisible: boolean
}) {
  const marked = useRef('')
  const ready = useInSight() && endVisible

  useEffect(() => {
    if (!ready || !newest || marked.current === newest) return
    marked.current = newest
    api
      .put<ConversationReadState>(`/api/v1/conversations/${conversation}/last-seen`, {
        message_uuid: newest
      })
      // The list and the notifications learn it as they learn it from another of the person's screens.
      .then((state) => events.emit('conversation_read', { ...state }))
      .catch(() => {
        // It is said again the next time the end comes into view.
        marked.current = ''
      })
  }, [ready, newest, conversation])
}
