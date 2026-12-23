import { router, useFocusEffect, useScrollToTop } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { FlatList, View } from 'react-native'

import { teamsQuery } from '@/api/people'
import type { ConversationListItem } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { Bell } from '@/features/avisos/Bell'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { routes } from '@/navigation/routes'
import { useNetwork } from '@/realtime/network'
import { useAgent, useCan } from '@/session/store'
import { conversationMatchesSearch } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState, ErrorNote } from '@/ui/states'
import { threadsQuery } from '../assistente/threads'
import { useDrafts } from '../compositor/drafts'
import { draftsQuery, settingsQuery } from '../queries'
import { AssistantRows } from './AssistantRows'
import { ConversationRow } from './ConversationRow'
import { InboxChips } from './InboxChips'
import { listKey, listQuery, readMore, shownRows, startOver, totalOf } from './listData'
import { openList, useListChoice, type OpenList } from './lists'
import { ListSearch, SearchEverywhere } from './ListSearch'
import { ListError, ListFooter, ListMessage, ListSkeleton } from './ListStates'
import { ListTitle } from './ListTitle'
import { draftTexts } from './preview'
import { openRowMenu } from './rowActions'
import { SelectionBar } from './SelectionBar'
import { closeSwipe } from '@/ui/SwipeRow'
import { useToday } from './useToday'

/** The search in every conversation takes at least this many letters. */
const MIN_SEARCH = 3
/** A list this short needs no word saying that it ended. */
const SHORT_LIST = 10

/** ConversationsScreen is the tab with the lists of conversations the person may read. */
export function ConversationsScreen() {
  const agent = useAgent()
  const open = openList(agent, useListChoice())
  return open ? <ConversationList open={open} /> : <NoAccess />
}

function NoAccess() {
  return (
    <Screen
      background="background"
      header={
        <Header
          plain
          background="background"
          title={t('globals.terms.conversation', 2)}
          actions={<Bell />}
        />
      }
    >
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

const NONE: ReadonlySet<string> = new Set()

function ConversationList({ open }: { open: OpenList }) {
  const styles = useStyles()
  const { list, inbox } = open
  const key = listKey(open).join()
  const me = useAgent()?.id
  const canWrite = useCan('conversations:write')
  const canSeeThreads = useCan('conversations:read_all')
  const ready = useListChoice((state) => state.ready)
  const online = useNetwork((state) => state.online)
  const today = useToday()

  const query = useScreenQuery({ ...listQuery(open), enabled: ready })
  const threads = useScreenQuery({ ...threadsQuery, enabled: canSeeThreads })
  const drafts = useScreenQuery(draftsQuery)
  const lastKinds = useDrafts((state) => state.last)
  const settings = useScreenQuery(settingsQuery)
  const teams = useScreenQuery(teamsQuery)
  const more = useMore(open)

  const [term, setTerm] = useState('')
  const [selected, setSelected] = useState(NONE)
  const [active, setActive] = useState<{ uuid: string; as: 'open' | 'menu' } | null>(null)
  // A selection belongs to one list.
  const [selectedIn, setSelectedIn] = useState(key)
  if (selectedIn !== key) {
    setSelectedIn(key)
    setSelected(NONE)
  }
  // Coming back, the conversation that was open is a row like the others.
  useFocusEffect(useCallback(() => setActive(null), []))

  const rows = shownRows(query.data, list, me)
  const search = term.trim()
  const searching = search !== ''
  const shown = searching ? rows.filter((row) => conversationMatchesSearch(row, search)) : rows
  const chosen = rows.filter((row) => selected.has(row.uuid))
  const selecting = chosen.length > 0
  const texts = draftTexts(drafts.data, lastKinds)
  const teamNames = new Map(teams.data?.map((team) => [team.id, team.name]))
  const hasMore = !query.isPlaceholderData && rows.length < totalOf(query.data)

  const scroller = useRef<FlatList<ConversationListItem>>(null)
  useScrollToTop(scroller)
  const refreshControl = usePullToRefresh(async () => {
    const [{ isSuccess }] = await Promise.all([
      query.refetch(),
      drafts.refetch(),
      canSeeThreads && threads.refetch()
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
  const press = (row: ConversationListItem) => {
    if (selecting) return toggle(row.uuid)
    setActive({ uuid: row.uuid, as: 'open' })
    // Unlike `push`, a second touch before the screen arrives does not open it twice.
    router.navigate(routes.conversation(row.uuid, row.mentioned_message_uuid ?? undefined))
  }
  const hold = (row: ConversationListItem) => {
    setActive({ uuid: row.uuid, as: 'menu' })
    void openRowMenu(row, searching ? undefined : () => toggle(row.uuid)).then(() =>
      setActive(null)
    )
  }
  const loadMore = () => {
    if (hasMore && !searching) more.load(rows.length)
  }

  return (
    <Screen
      background="background"
      header={
        <>
          {selecting ? (
            <SelectionBar
              selected={chosen}
              allSelected={chosen.length === rows.length}
              onSelectAll={(all) => setSelected(all ? new Set(rows.map((row) => row.uuid)) : NONE)}
              onClear={() => setSelected(NONE)}
            />
          ) : (
            <Header
              plain
              background="background"
              title={<ListTitle list={list} />}
              actions={
                <>
                  {canWrite ? (
                    <IconButton
                      header
                      icon="add-comment-outline-rounded"
                      label={t('conversation.newConversation')}
                      onPress={() => router.navigate(routes.newConversation())}
                    />
                  ) : null}
                  <Bell />
                </>
              }
            />
          )}
          <ListSearch
            term={term}
            onChange={(text) => {
              setTerm(text)
              // What is done to several conversations must not reach the ones the search hides.
              setSelected(NONE)
            }}
          />
          {list.kind === 'view' ? null : <InboxChips selected={inbox} />}
        </>
      }
    >
      <FlatList
        key={key}
        ref={scroller}
        data={shown}
        keyExtractor={(row) => row.uuid}
        renderItem={({ item }) => (
          <ConversationRow
            row={item}
            today={today}
            team={teamNames.get(item.assigned_team_id ?? 0)}
            draft={texts.get(item.uuid)}
            showSubject={settings.data?.['app.show_conversation_subject'] !== false}
            selecting={selecting}
            selected={selected.has(item.uuid)}
            active={active?.uuid === item.uuid ? active.as : null}
            onPress={press}
            onHold={hold}
          />
        )}
        initialNumToRender={12}
        windowSize={11}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={refreshControl}
        onScrollBeginDrag={closeSwipe}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (!more.failed) loadMore()
        }}
        ListHeaderComponent={
          <>
            {query.data && query.isError && online ? (
              <View style={styles.note}>
                <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
              </View>
            ) : null}
            {!searching && threads.data?.length ? (
              <AssistantRows threads={threads.data} today={today} />
            ) : null}
            {search.length >= MIN_SEARCH ? <SearchEverywhere term={search} /> : null}
          </>
        }
        ListEmptyComponent={
          query.isPending ? (
            <ListSkeleton />
          ) : !query.data ? (
            <ListError error={query.error} onRetry={() => void query.refetch()} />
          ) : searching ? (
            <ListMessage
              icon="search-off-rounded"
              title={t('globals.messages.noResultsFor', { query: search })}
            />
          ) : (
            <ListMessage
              icon="inbox-outline-rounded"
              title={t('conversation.noConversationsFound')}
            />
          )
        }
        ListFooterComponent={
          rows.length && !searching ? (
            <ListFooter
              loading={more.loading || query.isPlaceholderData}
              failed={more.failed}
              complete={!hasMore && rows.length > SHORT_LIST}
              onMore={loadMore}
            />
          ) : undefined
        }
      />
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
  list: { flexGrow: 1, paddingBottom: space(2) },
  note: { paddingHorizontal: space(4), paddingBottom: space(2) }
}))
