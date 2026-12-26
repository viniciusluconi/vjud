import type { UseQueryResult } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { router, useIsFocused, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { View } from 'react-native'

import { queryClient } from '@/api/queries'
import type { Conversation, Message } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { useAgent, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Card } from '@/ui/Card'
import { Glass } from '@/ui/Glass'
import { confirm, showMenu } from '@/ui/menus'
import { Screen } from '@/ui/Screen'
import { Spinner } from '@/ui/Spinner'
import { Centered, ErrorNote, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { Composer } from '../compositor/Composer'
import {
  discardOutgoing,
  retryOutgoing,
  useOutbox,
  type OutgoingMessage
} from '../compositor/outbox'
import { BAR_HEIGHT } from '../compositor/Round'
import { conversationKeys, conversationQuery, findRow, knownConversation } from '../queries'
import { openConversation, ThreadContext, type Lifted, type ThreadActions } from './context'
import { ConversationHeader } from './ConversationHeader'
import { pickEmoji } from './pickEmoji'
import { forwardMessage } from './ForwardSheet'
import { openAttachment } from './gallery'
import { useLive } from './live'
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

function OpenThread({ uuid, target }: { uuid: string; target?: string }) {
  const styles = useStyles()
  const me = useAgent()
  const focused = useIsFocused()
  const online = useNetwork((state) => state.online)
  const mayReply = useCan('messages:write')
  const mayNote = useCan('messages:write_private')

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
  // The thread needs all of them, and they come in any order.
  const drawn = Boolean(conversation && messages && me)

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

  const [unreadCount] = useState(() => findRow(uuid)?.unread_message_count ?? 0)
  const [unread, setUnread] = useState<Unread | null>()
  // What was in memory may not have the new messages yet, and the first of many comes with the older ones.
  if (unread === undefined && messages && thread.isFetchedAfterMount) {
    const found = unreadCount ? unreadOf(messages, unreadCount, !hasOlder(thread.data)) : null
    if (found !== undefined) setUnread(found)
  }

  // ---------------------------------------------------------------- what is being sent

  const own = outgoing.filter((message) => message.conversation === uuid)
  const lastOwn = own.at(-1)
  const [seenOwn, setSeenOwn] = useState(lastOwn?.echoId)
  if (lastOwn && lastOwn.echoId !== seenOwn) {
    setSeenOwn(lastOwn.echoId)
    setUnread(null)
  }

  // ---------------------------------------------------------------- going to a message

  const [wanted, setWanted] = useState<{ uuid: string; kind: 'quoted' | 'found' } | null>(null)
  // What takes it to a message later does not change where it began.
  const [opensAtMessage] = useState(target !== undefined)
  const [asked, setAsked] = useState<string>()
  if (target !== asked) {
    setAsked(target)
    if (target) setWanted({ uuid: target, kind: 'found' })
  }
  useEffect(() => {
    // Once: the same message may be asked for again, after the person has gone elsewhere.
    if (target) router.setParams({ mensagem: undefined })
  }, [target])
  useEffect(() => {
    if (!wanted || !drawn) return
    const seek = async () => {
      if (list.current?.show(wanted.uuid, wanted.kind)) return true
      // The newest are on their way: a notice opens the conversation before its message is known.
      if (thread.isFetching) return false
      if (thread.error && wanted.kind === 'found') throw thread.error
      if (!hasOlder(thread.data)) {
        toast.info(t('conversation.reply.notFoundInChat'))
        list.current?.settle()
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
        list.current?.settle()
        setWanted(null)
      }
    )
  }, [wanted, drawn, thread.data, thread.isFetching, thread.error, uuid])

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

  const openMenu = async (message: Message, lifted: Lifted) => {
    if (!me || !conversation) return
    const choice = await showMessageMenu({
      lifted,
      sent: message.type === 'outgoing',
      capabilities: capabilities(message, conversation, me),
      current: ownReaction(message)?.emoji
    })
    if (!choice) return
    if ('emoji' in choice) void react(message, choice.emoji, me)
    else if (choice.action === 'react') void reactWithAny(message)
    else if (choice.action === 'reply') setQuoted(uuid, message)
    else if (choice.action === 'forward') actions.forward(message)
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
    openMenu: (message, lifted) => void openMenu(message, lifted),
    openReactions: (message) => void openReactions(message),
    forward: (message) => {
      if (conversation) void forwardMessage({ message, conversation })
    },
    openFailure: (message, waiting) => void openFailure(message, waiting, me?.id),
    reply: (message) => setQuoted(uuid, message)
  }

  // ---------------------------------------------------------------- the screen

  const failure = thread.error ?? (known ? null : detail.error)
  const canCompose = mayReply || mayNote
  const footer = canCompose ? <Footer detail={detail} quoted={quoted} uuid={uuid} /> : null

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
      <Wallpaper />
      {conversation && messages && me ? (
        <ThreadContext value={{ conversation, actions }}>
          <Thread
            ref={list}
            conversation={uuid}
            rows={buildRows(messages, own, { me, unread: unread ?? null })}
            last={left || thread.isFetching ? undefined : messages[0]?.uuid}
            opensAtMessage={opensAtMessage}
            me={me.id}
            typing={typing}
            older={{ loading: older === 'loading', failed: older === 'failed', load: loadMore }}
            footer={footer}
          />
          {thread.error && online ? (
            <UnderHeader>
              <View style={styles.note}>
                <ErrorNote error={thread.error} onRetry={() => void thread.refetch()} />
              </View>
            </UnderHeader>
          ) : wanted ? (
            <UnderHeader>
              <Glass
                style={styles.seeking}
                accessible
                accessibilityRole="progressbar"
                accessibilityLabel={t('globals.terms.loading')}
              >
                <Spinner size={20} color="mutedForeground" />
              </Glass>
            </UnderHeader>
          ) : null}
        </ThreadContext>
      ) : failure ? (
        <Centered>
          <Card style={styles.failure}>
            <ErrorState
              error={failure}
              onRetry={() => {
                void detail.refetch()
                void thread.refetch()
              }}
            />
          </Card>
        </Centered>
      ) : (
        <ThreadSkeleton />
      )}
    </Screen>
  )
}

/** UnderHeader puts something over the messages, right under the header. */
function UnderHeader({ children }: { children: ReactNode }) {
  const styles = useStyles()
  const { top } = useArea()
  return (
    <View style={[styles.under, { top: top + space(2) }]} pointerEvents="box-none">
      {children}
    </View>
  )
}

/** Footer keeps the composer's place while the conversation is still being read, and says when it was not. */
function Footer({
  detail: { data, error, refetch },
  quoted,
  uuid
}: {
  detail: UseQueryResult<Conversation>
  quoted: Message | null
  uuid: string
}) {
  const styles = useStyles()
  if (data) {
    return <Composer conversation={data} quoted={quoted} onQuoteEnd={() => setQuoted(uuid, null)} />
  }
  return (
    <View style={styles.composerPlace}>
      {error ? (
        <View style={styles.note}>
          <ErrorNote error={error} onRetry={() => void refetch()} />
        </View>
      ) : null}
    </View>
  )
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
    title: t(doubtful ? 'app.thread.uncertain' : 'conversation.message.notSent'),
    description: doubtful
      ? t('app.thread.uncertainDescription')
      : (waiting?.error ?? message.meta.provider_failure_reason),
    items: [
      (waiting || mine) && {
        label: t(doubtful ? 'app.action.sendAgain' : 'viajud.action.tryAgain'),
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

const useStyles = createStyles((colors) => ({
  under: { position: 'absolute', left: space(4), right: space(4), alignItems: 'center' },
  // The messages would be seen through the notice.
  note: {
    alignSelf: 'stretch',
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  seeking: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  failure: { marginHorizontal: space(4) },
  // As tall as the composer.
  composerPlace: { minHeight: BAR_HEIGHT, paddingHorizontal: space(4), paddingBottom: space(2) }
}))
