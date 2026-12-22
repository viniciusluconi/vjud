import {
  focusManager,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type UseInfiniteQueryResult
} from '@tanstack/react-query'
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref
} from 'react'
import { View } from 'react-native'

import { isApiError } from '@/api/errors'
import type { AIThread, AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { useLock } from '@/session/lock'
import { useAgent, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { showMenu } from '@/ui/menus'
import { copyText } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { Wallpaper } from '../conversa/Wallpaper'
import { AssistantBubble } from './AssistantBubble'
import { AssistantComposer } from './AssistantComposer'
import { AssistantHeader } from './AssistantHeader'
import { AssistantThread, type ThreadHandle } from './AssistantThread'
import { chooseOpenItem } from './OpenItemsSheet'
import { forTouch, isAwaiting, isMine, rowsOf } from './thread'
import { markThreadRead, threadMessagesQuery, threadsQuery } from './threads'

/** AssistantScreen is the conversation between an AI assistant and the team. */
export function AssistantScreen() {
  const styles = useStyles()
  const { id } = useLocalSearchParams<{ id: string }>()
  const assistant = Number(id)
  const allowed = useCan('conversations:read_all')
  const threads = useQuery({ ...threadsQuery, enabled: allowed })
  const messages = useInfiniteQuery({ ...threadMessagesQuery(assistant), enabled: allowed })
  const thread = threads.data?.find((item) => item.assistant_id === assistant)
  const open = useRef<OpenThreadHandle>(null)

  // Turned off, deleted, or not for this person.
  const refused =
    isApiError(messages.error) && ['forbidden', 'notFound', 'input'].includes(messages.error.kind)
  const missing = threads.isSuccess && !threads.isFetching && !thread
  const unavailable = !allowed || missing || (refused && !messages.data)
  const failed = [messages, threads].find((query) => query.isError)
  const retry = () => {
    void messages.refetch()
    void threads.refetch()
  }

  return (
    <Screen
      header={
        <AssistantHeader
          assistant={assistant}
          thread={thread}
          onOpenItems={async () => {
            const uuid = await chooseOpenItem(assistant)
            if (uuid) open.current?.goTo(uuid)
          }}
        />
      }
    >
      <Wallpaper />
      {unavailable ? (
        <Centered>
          <EmptyState
            icon="smart-toy-outline-rounded"
            title={t('aiThread.unavailable')}
            description={t('aiThread.unavailableHint')}
          />
        </Centered>
      ) : messages.data ? (
        <>
          {failed ? (
            <View style={styles.error}>
              <ErrorNote error={failed.error} onRetry={retry} />
            </View>
          ) : null}
          <OpenThread
            key={assistant}
            ref={open}
            assistant={assistant}
            thread={thread}
            settled={!threads.isFetching && !messages.isFetching}
            query={messages}
          />
        </>
      ) : messages.isError ? (
        <Centered>
          <ErrorState error={messages.error} onRetry={retry} />
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}

/** How long a message that was looked for stays marked. */
const HIGHLIGHT_MS = 1600
/** Pages read at most to reach a message. */
const MAX_PAGES = 25
/** The list draws what arrived before it can go there. */
const DRAWN_MS = 50

interface OpenThreadHandle {
  /** Goes to a message, however far back it is. */
  goTo: (uuid: UUID) => void
}

interface OpenThreadProps {
  ref: Ref<OpenThreadHandle>
  assistant: number
  thread: AIThread | undefined
  /** What is known is what the server has now. */
  settled: boolean
  query: UseInfiniteQueryResult<InfiniteData<AIThreadMessage[]>>
}

function OpenThread({ ref, assistant, thread, settled, query }: OpenThreadProps) {
  const router = useRouter()
  const me = useAgent()?.id
  const canWrite = useCan('messages:write')
  const list = useRef<ThreadHandle>(null)
  const [replyTo, setReplyTo] = useState<AIThreadMessage | null>(null)
  const [highlighted, setHighlighted] = useState<UUID>()
  /** Where the reading stopped when the thread was opened. */
  const [opening, setOpening] = useState<{ from: number | null; count: number }>()

  // The first page is the newest, and each comes oldest first.
  const messages = [...(query.data?.pages ?? [])].reverse().flat()
  if (!opening && thread && settled) {
    const first = thread.unread
      ? messages.find((message) => message.id > thread.last_read_id && !isMine(message, me))
      : undefined
    setOpening({ from: first?.id ?? null, count: thread.unread })
  }
  const rows = rowsOf(messages, opening?.from ?? null).reverse()
  const newestAwaiting = rows.find(({ message }) => isAwaiting(message))?.message.uuid

  useReading(assistant, messages.at(-1)?.id, thread, opening !== undefined)

  useEffect(() => {
    if (!highlighted) return
    const timer = setTimeout(() => setHighlighted(undefined), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlighted])

  const goTo = async (uuid: UUID) => {
    let more = query.hasNextPage
    for (let page = 0; !list.current?.show(uuid); page++) {
      if (!more || page === MAX_PAGES) return toast.info(t('aiThread.messageNotFound'))
      const answer = await query.fetchNextPage()
      if (answer.isFetchNextPageError) return toast.error(answer.error)
      more = answer.hasNextPage
      await new Promise((resolve) => setTimeout(resolve, DRAWN_MS))
    }
    setHighlighted(uuid)
  }
  useImperativeHandle(ref, () => ({ goTo: (uuid) => void goTo(uuid) }))

  const openMenu = (message: AIThreadMessage) => {
    const conversation = message.conversation_uuid
    return showMenu({
      items: [
        canWrite && {
          label: t('conversation.message.reply'),
          icon: 'reply-rounded',
          onPress: () => setReplyTo(message)
        },
        {
          label: t('globals.terms.copy'),
          icon: 'content-copy-outline-rounded',
          onPress: () =>
            void copyText(forTouch(message.content.trim()), t('globals.messages.copied'))
        },
        conversation !== null && {
          label: t('aiThread.menu.openConversation'),
          icon: 'chat-bubble-outline-rounded',
          onPress: () => router.push(routes.conversation(conversation))
        }
      ]
    })
  }

  return (
    <AssistantThread
      ref={list}
      rows={rows}
      unread={opening?.count ?? 0}
      older={{
        has: query.hasNextPage,
        loading: query.isFetchingNextPage,
        failed: query.isFetchNextPageError,
        load: () => {
          if (query.hasNextPage && !query.isFetching) void query.fetchNextPage()
        }
      }}
      renderBubble={({ message, first }) => (
        <AssistantBubble
          message={message}
          first={first}
          highlighted={message.uuid === highlighted}
          hinted={message.uuid === newestAwaiting}
          onReply={() => setReplyTo(message)}
          onMenu={() => void openMenu(message)}
          onShow={(uuid) => void goTo(uuid)}
        />
      )}
      footer={
        canWrite ? (
          <AssistantComposer
            assistant={assistant}
            name={thread?.name ?? ''}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onShow={(uuid) => void goTo(uuid)}
            onSent={() => {
              setReplyTo(null)
              setOpening({ from: null, count: 0 })
              setTimeout(() => list.current?.scrollToEnd(), DRAWN_MS)
            }}
          />
        ) : null
      }
    />
  )
}

/** useReading tells the server what was read while the person has the thread before their eyes. */
function useReading(
  assistant: number,
  newest: number | undefined,
  thread: AIThread | undefined,
  opened: boolean
) {
  const focused = useIsFocused()
  const locked = useLock((state) => state.locked)
  const inFront = useSyncExternalStore(
    (onChange) => focusManager.subscribe(onChange),
    () => focusManager.isFocused()
  )
  const reading = opened && focused && inFront && !locked
  const unread = thread?.unread
  useEffect(() => {
    if (reading && newest) void markThreadRead(assistant, newest)
    // Whatever arrives meanwhile counts as read too, and brings the count back to zero.
  }, [reading, newest, unread, assistant])
}

const useStyles = createStyles(() => ({ error: { padding: space(4) } }))
