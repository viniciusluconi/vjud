import * as Clipboard from 'expo-clipboard'
import { router, Stack, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import { queryClient } from '@/api/queries'
import type { Conversation, ConversationListItem, Message } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { useAgent, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { confirm, showMenu } from '@/ui/menus'
import { Screen } from '@/ui/Screen'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { Composer } from '../compositor/Composer'
import {
  discardOutgoing,
  retryOutgoing,
  useOutbox,
  type OutgoingMessage
} from '../compositor/outbox'
import { conversationKeys, conversationQuery, knownConversation } from '../queries'
import { AssignNotice } from './AssignNotice'
import { openConversation, ThreadContext, type Frame, type ThreadActions } from './context'
import { ConversationHeader } from './ConversationHeader'
import { pickEmoji } from './EmojiSheet'
import { forwardMessage } from './ForwardSheet'
import { openAttachment } from './gallery'
import { useLive } from './live'
import { LoadingBar } from './LoadingBar'
import { canReply, capabilities, messageText, ownReaction, reactionsOf } from './messageActions'
import { showMessageMenu } from './MessageMenu'
import { hasOlder, loadOlder, threadQuery } from './messages'
import { closePlayer, pausePlayback } from './player'
import { setQuoted, useQuoted } from './quotes'
import { showReactions } from './ReactionsSheet'
import { deleteNote, react, retry } from './requests'
import { buildRows, unreadOf, type Unread } from './rows'
import { Thread, type ThreadHandle } from './Thread'
import { ThreadSkeleton } from './ThreadSkeleton'
import { Wallpaper } from './Wallpaper'

type Params = { uuid: string; mensagem?: string }

/** ConversationScreen is an open conversation, from any list, notification or link. */
export function ConversationScreen() {
  const { uuid, mensagem } = useLocalSearchParams<Params>()
  return <OpenThread key={uuid} uuid={uuid} target={mensagem} />
}

/** unreadInLists is how many messages the lists say were not read when the conversation was opened. */
function unreadInLists(uuid: string) {
  const known = knownConversation(uuid)
  if (known && 'unread_message_count' in known) return known.unread_message_count
  const lists = queryClient.getQueriesData<{ pages: { results: ConversationListItem[] }[] }>({
    queryKey: conversationKeys.lists
  })
  for (const [, data] of lists) {
    const row = data?.pages.flatMap(({ results }) => results).find((item) => item.uuid === uuid)
    if (row) return row.unread_message_count
  }
  return 0
}

function OpenThread({ uuid, target }: { uuid: string; target?: string }) {
  const styles = useStyles()
  const me = useAgent()
  const focused = useIsFocused()
  const online = useNetwork((state) => state.online)
  const mayReply = useCan('messages:write')
  const mayNote = useCan('messages:write_private')
  const mayAssign = useCan('conversations:update_user_assignee')

  const detail = useScreenQuery(conversationQuery(uuid))
  const thread = useScreenQuery(threadQuery(uuid))
  const { typing, deleted } = useLive(uuid)
  const outgoing = useOutbox((state) => state.messages)
  const quoted = useQuoted(uuid)
  const list = useRef<ThreadHandle>(null)

  const [row] = useState(() => knownConversation(uuid))
  const known = detail.data ?? row
  const conversation = known && openConversation(known)
  const messages = thread.data?.messages

  // ---------------------------------------------------------------- leaving

  const [left, setLeft] = useState(false)
  useEffect(() => {
    if (!deleted || !focused) return
    toast.info(t('app.thread.deleted'))
    router.back()
  }, [deleted, focused])
  useEffect(() => {
    if (!deleted) return
    // Forgotten only when the screen is gone, or it would ask for it again.
    return () => {
      queryClient.removeQueries({ queryKey: conversationQuery(uuid).queryKey })
      queryClient.removeQueries({ queryKey: conversationKeys.messages(uuid) })
    }
  }, [deleted, uuid])
  useEffect(() => {
    if (!focused) pausePlayback()
  }, [focused])
  useEffect(() => closePlayer, [])

  // ---------------------------------------------------------------- what was not read on opening

  const [unreadCount] = useState(() => unreadInLists(uuid))
  const [unread, setUnread] = useState<Unread | null>()
  // What was in memory may not have the new messages yet.
  if (unread === undefined && messages && thread.isFetchedAfterMount && me) {
    setUnread(unreadCount ? unreadOf(messages, unreadCount, me.id) : null)
  }

  // ---------------------------------------------------------------- what is being sent

  const [offersAssign, setOffersAssign] = useState(false)
  const own = outgoing.filter((message) => message.conversation === uuid)
  const lastOwn = own.at(-1)
  const [seenOwn, setSeenOwn] = useState(lastOwn?.echoId)
  if (lastOwn && lastOwn.echoId !== seenOwn) {
    setSeenOwn(lastOwn.echoId)
    setUnread(null)
    if (!lastOwn.private && mayAssign && detail.data?.assigned_user_id === null) {
      setOffersAssign(true)
    }
  }

  // ---------------------------------------------------------------- going to a message

  const [wanted, setWanted] = useState<{ uuid: string; kind: 'quoted' | 'found' } | null>(
    target ? { uuid: target, kind: 'found' } : null
  )
  const [openedAt, setOpenedAt] = useState(target)
  if (target && target !== openedAt) {
    setOpenedAt(target)
    setWanted({ uuid: target, kind: 'found' })
  }
  useEffect(() => {
    if (!wanted || !thread.data) return
    const seek = async () => {
      if (list.current?.show(wanted.uuid, wanted.kind)) return true
      if (!hasOlder(thread.data)) {
        toast.info(t('conversation.reply.notFoundInChat'))
        return true
      }
      // Each page that arrives brings this here again, until the message is in one of them.
      await loadOlder(uuid)
      return false
    }
    seek().then(
      (done) => {
        if (done) setWanted(null)
      },
      (error) => {
        toast.error(error)
        setWanted(null)
      }
    )
  }, [wanted, thread.data, uuid])

  const [older, setOlder] = useState<'idle' | 'loading' | 'failed'>('idle')
  const loadMore = () => {
    if (!hasOlder(thread.data) || older === 'loading') return
    setOlder('loading')
    loadOlder(uuid).then(
      () => setOlder('idle'),
      (error) => {
        setOlder('failed')
        toast.error(error)
      }
    )
  }

  // ---------------------------------------------------------------- what can be done to a message

  const openMenu = async (message: Message, frame: Frame) => {
    if (!me || !conversation) return
    const choice = await showMessageMenu({
      frame,
      sent: message.type === 'outgoing',
      capabilities: capabilities(message, conversation, me),
      current: ownReaction(message)?.emoji
    })
    if (!choice) return
    if ('emoji' in choice) void react(message, choice.emoji, me)
    else if (choice.action === 'react') void reactWithAny(message)
    else if (choice.action === 'reply') setQuoted(uuid, message)
    else if (choice.action === 'forward') void forwardMessage({ message, conversation })
    else if (choice.action === 'copy') {
      await Clipboard.setStringAsync(messageText(message))
      toast.success(t('globals.messages.copied'))
    } else if (await confirmDeletion()) void deleteNote(message)
  }

  const reactWithAny = async (message: Message) => {
    const emoji = await pickEmoji()
    if (emoji && me) void react(message, emoji, me)
  }

  const openReactions = async (message: Message) => {
    if (!me || !conversation) return
    const choice = await showReactions({
      reactions: reactionsOf(message),
      conversation,
      canReact: canReply(message, conversation, me)
    })
    if (choice === 'add') void reactWithAny(message)
    if (choice === 'remove') void react(message, '', me)
  }

  const actions: ThreadActions = {
    showQuoted: (quotedUuid) => setWanted({ uuid: quotedUuid, kind: 'quoted' }),
    openFile: (message, file) =>
      openAttachment(message, file, { messages: messages ?? [], me: me?.id }),
    openMenu: (message, frame) => void openMenu(message, frame),
    openReactions: (message) => void openReactions(message),
    openFailure: (message, waiting) => void openFailure(message, waiting, me?.id),
    reply: (message) => setQuoted(uuid, message)
  }

  // ---------------------------------------------------------------- the screen

  const failure = thread.error ?? (known ? null : detail.error)
  const canCompose = mayReply || mayNote
  const footer = canCompose ? <Footer detail={detail.data} quoted={quoted} uuid={uuid} /> : null
  const loading = wanted !== null || (!messages && !failure) || (!known && detail.isPending)

  return (
    <Screen
      header={
        <ConversationHeader
          known={conversation}
          detail={detail.data}
          loading={!known && detail.isPending}
          typing={typing}
          onLeaveUnread={() => setLeft(true)}
        />
      }
    >
      {/* The whole screen goes back only from its edge: over a bubble the same gesture answers it. */}
      <Stack.Screen options={{ fullScreenGestureEnabled: false }} />
      <Wallpaper />
      {conversation && messages && me ? (
        <ThreadContext.Provider value={{ conversation, actions }}>
          <Thread
            ref={list}
            conversation={uuid}
            rows={buildRows(messages, own, { me, unread: unread ?? null })}
            last={left || thread.isFetching ? undefined : messages[0]?.uuid}
            opensAtMessage={target !== undefined}
            me={me.id}
            typing={typing}
            older={{ loading: older === 'loading', failed: older === 'failed', load: loadMore }}
            footer={footer}
            notice={
              offersAssign && detail.data?.assigned_user_id === null ? (
                <AssignNotice
                  conversation={uuid}
                  me={me.id}
                  onClose={() => setOffersAssign(false)}
                />
              ) : null
            }
          />
          {thread.error && online ? (
            <View style={styles.note}>
              <ErrorNote error={thread.error} onRetry={() => void thread.refetch()} />
            </View>
          ) : null}
        </ThreadContext.Provider>
      ) : failure ? (
        <Centered>
          <ErrorState
            error={failure}
            onRetry={() => {
              void detail.refetch()
              void thread.refetch()
            }}
          />
        </Centered>
      ) : (
        <ThreadSkeleton />
      )}
      {loading ? <LoadingBar /> : null}
    </Screen>
  )
}

/** Footer keeps the composer's place while the conversation is still being read. */
function Footer({
  detail,
  quoted,
  uuid
}: {
  detail: Conversation | undefined
  quoted: Message | null
  uuid: string
}) {
  const styles = useStyles()
  if (!detail) return <View style={styles.composerPlace} />
  return <Composer conversation={detail} quoted={quoted} onQuoteEnd={() => setQuoted(uuid, null)} />
}

const confirmDeletion = () =>
  confirm({
    title: t('globals.messages.areYouAbsolutelySure'),
    description: t('conversation.deletePrivateNoteConfirmation'),
    action: t('globals.messages.delete'),
    variant: 'destructive'
  })

/** openFailure says why a message did not go, and offers what can still be done. */
async function openFailure(
  message: Message,
  waiting: OutgoingMessage | undefined,
  me: number | undefined
) {
  const doubtful = waiting?.state === 'uncertain'
  const mine = message.sender_id === me
  await showMenu({
    title: t(doubtful ? 'app.thread.uncertain' : 'app.thread.notSent'),
    description: doubtful
      ? t('app.thread.uncertainDescription')
      : (waiting?.error ?? message.meta.provider_failure_reason),
    items: [
      (waiting || mine) && {
        label: t(doubtful ? 'app.thread.sendAnyway' : 'viajud.action.tryAgain'),
        icon: 'replay-rounded',
        onPress: () => void (waiting ? retryOutgoing(waiting.echoId) : retry(message))
      },
      waiting && {
        label: t('conversation.media.discard'),
        icon: 'delete-outline-rounded',
        destructive: true,
        onPress: () => discardOutgoing(waiting.echoId)
      }
    ]
  })
}

const useStyles = createStyles(() => ({
  note: { position: 'absolute', top: space(2), left: space(3), right: space(3) },
  composerPlace: { height: 64 }
}))
