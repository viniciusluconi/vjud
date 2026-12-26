import { router, useFocusEffect, useScrollToTop } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { View, type FlatList as NativeFlatList } from 'react-native'
import { useSharedValue, withTiming } from 'react-native-reanimated'

import { queryClient } from '@/api/queries'
import { useScreenQuery } from '@/api/useScreenQuery'
import { Bell } from '@/features/avisos/Bell'
import { ASK_ROOM, AskButton } from '@/features/juno/AskButton'
import { chatQuery, useUnreadAnswers } from '@/features/juno/chat'
import { JunoRow } from '@/features/juno/JunoRow'
import { withJunoRow } from '@/features/juno/messages'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { routes } from '@/navigation/routes'
import { useTabsPlace } from '@/navigation/tabs'
import { useNetwork } from '@/realtime/network'
import { useAgent, useCan } from '@/session/store'
import { MARGIN, createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { IconButton } from '@/ui/Button'
import { Header, HeaderAction } from '@/ui/Header'
import { showMenu, type MenuItem } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { FlatList } from '@/ui/scroll'
import { Centered, EmptyState, ErrorNote } from '@/ui/states'
import { closeSwipe } from '@/ui/SwipeRow'
import { threadsQuery } from '../assistente/threads'
import { viewMenu } from '../visualizacoes/viewMenu'
import { useViews } from '../visualizacoes/views'
import { AssistantRows } from './AssistantRows'
import { ConversationRow } from './ConversationRow'
import {
  countsQuery,
  hasMoreRows,
  listKey,
  listQuery,
  readMore,
  shownRows,
  startOver,
  type RowItem
} from './listData'
import { chooseInbox, chooseList, openList, useListChoice, type OpenList } from './lists'
import { ListError, ListFooter, ListMessage, ListSkeleton } from './ListStates'
import { ListTop } from './ListTop'
import { canChangeSeveral } from './rowActions'
import { ASIDE } from './RowLayout'
import { SelectionActions, type Change } from './SelectionActions'
import { useRowExtras } from './useRowExtras'

const TITLE = t('globals.terms.conversation', 2)

/** ConversationsScreen is the tab with the lists of conversations the person may read. */
export function ConversationsScreen() {
  const agent = useAgent()
  const open = openList(agent, useListChoice())
  return open ? <ConversationList open={open} /> : <NoAccess />
}

function NoAccess() {
  return (
    <Screen tab background="background" header={<Header title={TITLE} actions={<Bell />} />}>
      <Centered>
        <EmptyState
          icon="lock-outline-rounded"
          title={t('app.list.noAccess')}
          description={t('app.list.noAccessHint')}
        />
      </Centered>
    </Screen>
  )
}

function ConversationList({ open }: { open: OpenList }) {
  const styles = useStyles()
  const { list, inbox } = open
  const key = listKey(open).join()
  const agent = useAgent()
  const me = agent?.id
  const canWrite = useCan('conversations:write')
  const canRead = useCan('conversations:read')
  const canReadAll = useCan('conversations:read_all')
  const ready = useListChoice((state) => state.ready)
  const online = useNetwork((state) => state.online)

  const query = useScreenQuery({ ...listQuery(open), enabled: ready })
  const threads = useScreenQuery({ ...threadsQuery, enabled: canReadAll })
  const extras = useRowExtras()
  const views = useViews()
  const more = useMore(open)

  /** The conversations marked, while there is something to be done to several. */
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [changing, setChanging] = useState<Change | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  // A selection belongs to one list.
  const [selectedIn, setSelectedIn] = useState(key)
  if (selectedIn !== key) {
    setSelectedIn(key)
    setSelected(null)
  }
  // Coming back, the conversation that was open is a row like the others.
  useFocusEffect(useCallback(() => setOpened(null), []))

  const rows = shownRows(query.data, list, me)
  const selecting = selected !== null
  useTabsPlace(selecting)
  const chosen = rows.filter((row) => selected?.has(row.uuid))
  const allChosen = chosen.length === rows.length
  const count = t('conversation.bulkActions.selected', chosen.length)
  useAnnounce(chosen.length ? count : '')
  const aside = useSharedValue(0)
  useEffect(() => {
    aside.set(withTiming(selecting ? ASIDE : 0, { duration: 250 }))
  }, [selecting, aside])

  const hasMore = !query.isPlaceholderData && hasMoreRows(query.data)
  // Juno and the assistants are of no inbox, and nobody takes care of them: they are only in the list of everything
  // and, with something not read, in the list of that.
  const juno = useScreenQuery(chatQuery).data?.messages.at(-1)
  const hasAnswers = useUnreadAnswers() > 0
  const isUnread = list.kind === 'unread'
  const isArchived = list.kind === 'archived'
  const isFavorites = list.kind === 'favorites'
  const hasAll = list.kind === 'all' && inbox === null
  const hasNotRead = isUnread && inbox === null
  const withJuno =
    juno && query.data && (hasAll || (hasNotRead && hasAnswers))
      ? withJunoRow(rows, juno, hasMore)
      : rows
  const assistants = (threads.data ?? []).filter(({ unread }) => hasAll || (hasNotRead && unread))

  const scroller = useRef<NativeFlatList>(null)
  useScrollToTop(scroller)
  // Another list begins at its top.
  useEffect(() => {
    scroller.current?.scrollToOffset({ offset: 0, animated: false })
  }, [key])
  const refreshControl = usePullToRefresh(async () => {
    const [{ isSuccess }] = await Promise.all([
      query.refetch(),
      extras.refetch(),
      canReadAll && threads.refetch(),
      queryClient.invalidateQueries({ queryKey: countsQuery.queryKey })
    ])
    if (isSuccess) startOver(open)
  })

  const toggle = (uuid: string) => {
    haptics.selection()
    setSelected((before) => {
      const after = new Set(before)
      if (!after.delete(uuid)) after.add(uuid)
      return after
    })
  }
  const press = (row: RowItem) => {
    if (selecting) return toggle(row.uuid)
    setOpened(row.uuid)
    // Unlike `push`, a second touch before the screen arrives does not open it twice.
    router.navigate(routes.conversation(row.uuid, row.mentioned_message_uuid ?? undefined))
  }
  const loadMore = () => {
    if (hasMore) more.load(rows.length)
  }

  const ownView = list.kind === 'view' && views.own.data?.find(({ id }) => id === list.id)
  const options: (MenuItem | { heading: string } | false)[] = [
    canChangeSeveral(agent?.permissions ?? []) && {
      label: t('app.list.select'),
      icon: 'check-circle-outline-rounded',
      disabled: !rows.length,
      onPress: () => setSelected(new Set())
    },
    views.canManage && {
      label: t('command.newView'),
      icon: 'add-rounded',
      onPress: () => router.navigate(routes.view())
    },
    ...(ownView ? [{ heading: ownView.name }, ...viewMenu(ownView.id)] : [])
  ]
  const isFiltered = inbox !== null || (list.kind !== 'all' && canRead)

  return (
    <Screen
      tab
      background="background"
      header={
        selecting ? (
          <Header
            title={chosen.length ? count : TITLE}
            leading={
              <IconButton
                header
                icon="close-rounded"
                label={t('globals.messages.cancel')}
                // What is being done to them does not stop.
                disabled={changing !== null}
                onPress={() => setSelected(null)}
              />
            }
            actions={
              <IconButton
                header
                icon="checklist-rounded"
                color={allChosen ? 'primary' : 'foreground'}
                label={
                  allChosen
                    ? t('conversation.bulkActions.clearSelection')
                    : t('conversation.bulkActions.selectAll')
                }
                onPress={() => setSelected(new Set(allChosen ? [] : rows.map(({ uuid }) => uuid)))}
              />
            }
          />
        ) : (
          <Header
            title={TITLE}
            leading={
              options.some(Boolean) ? (
                <IconButton
                  header
                  icon="more-horiz-rounded"
                  label={t('globals.messages.moreActions')}
                  onPress={() => void showMenu({ items: options })}
                />
              ) : null
            }
            actions={
              <>
                <IconButton
                  header
                  icon="search-rounded"
                  label={t('globals.terms.search')}
                  onPress={() => router.navigate(routes.search())}
                />
                <Bell />
              </>
            }
            main={
              canWrite ? (
                <HeaderAction
                  icon="add-rounded"
                  label={t('conversation.newConversation')}
                  onPress={() => router.navigate(routes.newConversation())}
                />
              ) : null
            }
          />
        )
      }
      footer={
        selecting ? (
          <SelectionActions
            selected={chosen}
            running={changing}
            onRunning={setChanging}
            onDone={() => setSelected(null)}
          />
        ) : undefined
      }
    >
      <FlatList
        ref={scroller}
        testID="conversas"
        data={withJuno}
        keyExtractor={(row) => row.uuid}
        renderItem={({ item }) =>
          'role' in item ? (
            <JunoRow message={item} today={extras.today} disabled={selecting} aside={aside} />
          ) : (
            <ConversationRow
              row={item}
              {...extras.of(item)}
              ofTeam={list.kind === 'team'}
              open={opened === item.uuid}
              selecting={selecting}
              selected={selected?.has(item.uuid)}
              aside={aside}
              onPress={press}
              onSelect={toggle}
            />
          )
        }
        initialNumToRender={10}
        windowSize={11}
        contentContainerStyle={styles.list}
        refreshControl={refreshControl}
        onScrollBeginDrag={closeSwipe}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (!more.failed) loadMore()
        }}
        ListHeaderComponent={
          <>
            <ListTop open={open} views={views} disabled={selecting} />
            {query.data && query.isError && online ? (
              <View style={styles.note}>
                <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
              </View>
            ) : null}
            {assistants.length ? (
              <AssistantRows
                threads={assistants}
                today={extras.today}
                disabled={selecting}
                aside={aside}
              />
            ) : null}
          </>
        }
        ListEmptyComponent={
          query.isPending ? (
            <ListSkeleton />
          ) : !query.data ? (
            <ListError error={query.error} onRetry={() => void query.refetch()} />
          ) : isUnread && assistants.length ? undefined : (
            <ListMessage
              text={t(
                isUnread
                  ? 'conversation.noUnread'
                  : isFavorites
                    ? 'conversation.noFavorites'
                    : isArchived
                      ? 'conversation.noArchived'
                      : 'conversation.noConversationsFound'
              )}
              action={
                isFiltered
                  ? {
                      label: t('conversation.seeAll'),
                      onPress: () => {
                        chooseList(null)
                        chooseInbox(null)
                      }
                    }
                  : canWrite
                    ? {
                        label: t('conversation.newConversation'),
                        onPress: () => router.navigate(routes.newConversation())
                      }
                    : undefined
              }
            />
          )
        }
        ListFooterComponent={
          rows.length ? (
            <ListFooter
              loading={more.loading || query.isPlaceholderData}
              failed={more.failed}
              complete={!hasMore}
              onMore={loadMore}
            />
          ) : undefined
        }
      />
      {selecting ? null : <AskButton />}
    </Screen>
  )
}

/** useMore reads the rows after the ones loaded, one request at a time. */
function useMore(open: OpenList) {
  const key = listKey(open).join()
  const [last, setLast] = useState<{ key: string; state: 'idle' | 'loading' | 'failed' }>()
  const state = last?.key === key ? last.state : 'idle'
  return {
    loading: state === 'loading',
    failed: state === 'failed',
    load: (loaded: number) => {
      if (state === 'loading') return
      setLast({ key, state: 'loading' })
      readMore(open, loaded).then(
        () => setLast({ key, state: 'idle' }),
        () => setLast({ key, state: 'failed' })
      )
    }
  }
}

const useStyles = createStyles(() => ({
  list: { flexGrow: 1, paddingBottom: ASK_ROOM },
  note: { paddingHorizontal: MARGIN, paddingBottom: space(3) }
}))
