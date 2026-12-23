import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { View } from 'react-native'

import { isApiError } from '@/api/errors'
import type { AIThread, AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { useNetwork } from '@/realtime/network'
import { useAgent, useCan } from '@/session/store'
import { isAwaitingTeam } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Card } from '@/ui/Card'
import type { MenuItem } from '@/ui/menus'
import { copyText } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { useInSight } from '../conversa/live'
import { flash } from '../conversa/ThreadRow'
import { ThreadSkeleton } from '../conversa/ThreadSkeleton'
import { Wallpaper } from '../conversa/Wallpaper'
import { AssistantBubble } from './AssistantBubble'
import { AssistantComposer } from './AssistantComposer'
import { AssistantHeader } from './AssistantHeader'
import { AssistantThread, ThreadNote, type ThreadHandle } from './AssistantThread'
import { chooseOpenItem } from './OpenItemsSheet'
import { forTouch, isMine, rowsOf } from './thread'
import { markThreadRead, threadMessagesQuery, threadsQuery } from './threads'

/** Pages read at most to reach a message. */
const MAX_PAGES = 25
/** The list draws what arrived before it can go there. */
const DRAWN_MS = 50

/** AssistantScreen is the conversation between an AI assistant and the team. */
export function AssistantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <OpenThread key={id} assistant={Number(id)} />
}

function OpenThread({ assistant }: { assistant: number }) {
  const styles = useStyles()
  const router = useRouter()
  const me = useAgent()?.id
  const canWrite = useCan('messages:write')
  const online = useNetwork((state) => state.online)
  const threads = useQuery(threadsQuery)
  const query = useInfiniteQuery(threadMessagesQuery(assistant))
  const thread = threads.data?.find((item) => item.assistant_id === assistant)
  const name = thread?.name ?? ''
  const list = useRef<ThreadHandle>(null)
  const [replyTo, setReplyTo] = useState<AIThreadMessage | null>(null)
  /** Where the reading stopped when the thread was opened. */
  const [opening, setOpening] = useState<{ from: number | null; count: number }>()

  // Turned off or deleted.
  const refused =
    isApiError(query.error) && ['forbidden', 'notFound', 'input'].includes(query.error.kind)
  const missing = threads.isSuccess && !threads.isFetching && !thread
  const unavailable = missing || (refused && !query.data)
  // Older messages say by themselves why they did not come, and without a connection the screen does.
  const failed = online && ((!query.isFetchNextPageError && query.error) || threads.error)
  const retry = () => {
    void query.refetch()
    void threads.refetch()
  }

  // The first page is the newest, and each comes oldest first.
  const messages = [...(query.data?.pages ?? [])].reverse().flat()
  // Only once what is known is what the server has now.
  if (!opening && query.data && thread && !threads.isFetching && !query.isFetching) {
    const first = thread.unread
      ? messages.find((message) => message.id > thread.last_read_id && !isMine(message, me))
      : undefined
    setOpening({ from: first?.id ?? null, count: thread.unread })
  }
  const rows = rowsOf(messages, opening?.from ?? null).reverse()
  const newestAwaiting = rows.find(({ message }) => isAwaitingTeam(message))?.key

  useReading(assistant, messages.at(-1)?.id, thread, opening !== undefined)

  /** Goes to a message, however far back it is. */
  const goTo = async (uuid: UUID, kind: 'quoted' | 'found') => {
    let more = query.hasNextPage
    for (let page = 0; !list.current?.show(uuid); page++) {
      if (!more || page === MAX_PAGES) return toast.info(t('aiThread.messageNotFound'))
      const answer = await query.fetchNextPage()
      if (answer.isFetchNextPageError) return toast.error(answer.error)
      more = answer.hasNextPage
      await new Promise((resolve) => setTimeout(resolve, DRAWN_MS))
    }
    flash(uuid, kind)
  }
  const showQuoted = (uuid: UUID) => void goTo(uuid, 'quoted')

  const menuOf = (message: AIThreadMessage): MenuItem[] => {
    const conversation = message.conversation_uuid
    return [
      canWrite && {
        label: t('conversation.message.reply'),
        icon: 'reply-rounded' as const,
        onPress: () => setReplyTo(message)
      },
      {
        label: t('globals.terms.copy'),
        icon: 'content-copy-outline-rounded' as const,
        onPress: () => void copyText(forTouch(message.content.trim()), t('globals.messages.copied'))
      },
      conversation !== null && {
        label: t('aiThread.menu.openConversation'),
        icon: 'chat-bubble-outline-rounded' as const,
        onPress: () => router.navigate(routes.conversation(conversation))
      }
    ].filter((item) => item !== false)
  }

  return (
    <Screen
      header={
        <AssistantHeader
          assistant={assistant}
          thread={thread}
          onOpenItems={async () => {
            const uuid = await chooseOpenItem(assistant)
            if (uuid) void goTo(uuid, 'found')
          }}
        />
      }
      footer={
        canWrite && !unavailable && (query.data || query.isPending) ? (
          <AssistantComposer
            assistant={assistant}
            name={name}
            ready={query.data !== undefined}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onShow={showQuoted}
            onSent={() => {
              setReplyTo(null)
              setOpening({ from: null, count: 0 })
              setTimeout(() => list.current?.scrollToEnd(), DRAWN_MS)
            }}
          />
        ) : null
      }
    >
      <Wallpaper />
      {unavailable ? (
        <Centered>
          <Card style={styles.state}>
            <EmptyState
              icon="smart-toy-outline-rounded"
              title={t('aiThread.unavailable')}
              description={t('aiThread.unavailableHint')}
            />
          </Card>
        </Centered>
      ) : query.data ? (
        <>
          <AssistantThread
            ref={list}
            rows={rows}
            unread={opening?.count ?? 0}
            older={{
              has: query.hasNextPage,
              loading: query.isFetchingNextPage,
              error: query.isFetchNextPageError ? query.error : null,
              load: () => {
                if (query.hasNextPage && !query.isFetching) void query.fetchNextPage()
              }
            }}
            renderBubble={({ message, first, last }) => (
              <AssistantBubble
                message={message}
                assistant={name}
                first={first}
                last={last}
                hinted={message.uuid === newestAwaiting}
                menu={menuOf(message)}
                onReply={() => setReplyTo(message)}
                onShow={showQuoted}
              />
            )}
          />
          {failed ? (
            <UnderHeader>
              <ThreadNote error={failed} onRetry={retry} />
            </UnderHeader>
          ) : null}
        </>
      ) : query.isError ? (
        <Centered>
          <Card style={styles.state}>
            <ErrorState error={query.error} onRetry={retry} />
          </Card>
        </Centered>
      ) : (
        <ThreadSkeleton />
      )}
    </Screen>
  )
}

/** UnderHeader puts something over the messages, right under the bar. */
function UnderHeader({ children }: { children: ReactNode }) {
  const styles = useStyles()
  const { top } = useArea()
  return <View style={[styles.under, { top: top + space(2) }]}>{children}</View>
}

/** useReading tells the server what was read while the person has the thread before their eyes. */
function useReading(
  assistant: number,
  newest: number | undefined,
  thread: AIThread | undefined,
  opened: boolean
) {
  const reading = useInSight() && opened
  const unread = thread?.unread
  useEffect(() => {
    if (reading && newest) void markThreadRead(assistant, newest)
    // Whatever arrives meanwhile counts as read too, and brings the count back to zero.
  }, [reading, newest, unread, assistant])
}

const useStyles = createStyles(() => ({
  state: { marginHorizontal: space(4) },
  under: { position: 'absolute', left: space(4), right: space(4) }
}))
