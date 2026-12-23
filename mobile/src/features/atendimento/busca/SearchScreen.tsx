import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult
} from '@tanstack/react-query'
import { useIsFocused, useLocalSearchParams } from 'expo-router'
import { useState, type ReactElement } from 'react'
import { FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { CursorPage, SearchSort } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { useDebounced } from '@/lib/useDebounced'
import { useCan } from '@/session/store'
import { createStyles, radius, space } from '@/theme'
import { Tabs } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { SearchField } from '@/ui/Input'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { Text } from '@/ui/Text'
import { filtersParam, NO_FILTERS } from './filters'
import {
  contactSearch,
  conversationSearch,
  MAX_CONTACTS,
  messageSearch,
  MIN_LENGTH
} from './queries'
import { ContactRow, ConversationRow, MessageRow } from './results'
import { SearchTools } from './SearchTools'

type Kind = 'conversations' | 'messages' | 'contacts'
type Results<T> = UseInfiniteQueryResult<InfiniteData<CursorPage<T>>>

const LABELS: Record<Kind, string> = {
  conversations: t('globals.terms.conversation', 2),
  messages: t('globals.terms.message', 2),
  contacts: t('globals.terms.contact', 2)
}

const itemsOf = <T,>({ data }: Results<T>) => data?.pages.flatMap((page) => page.results) ?? []

/** The search in every conversation, message and contact. Each kind stands on its own: one may fail alone. */
export function SearchScreen() {
  const styles = useStyles()
  const subscribed = useIsFocused()
  const { termo = '' } = useLocalSearchParams<{ termo?: string }>()
  const [text, setText] = useState(termo)
  const [picked, setPicked] = useState<Kind | null>(null)
  const [filters, setFilters] = useState(NO_FILTERS)
  const [sorts, setSorts] = useState<Record<'conversations' | 'messages', SearchSort>>({
    conversations: 'newest',
    messages: 'newest'
  })
  const allowed: Record<Kind, boolean> = {
    conversations: useCan('conversations:read'),
    messages: useCan('messages:read'),
    contacts: useCan('contacts:read')
  }

  const term = useDebounced(text.trim())
  const search = { term, filters: filtersParam(filters) }
  const results = {
    conversations: useInfiniteQuery({
      ...conversationSearch({ ...search, sort: sorts.conversations }, allowed.conversations),
      subscribed
    }),
    messages: useInfiniteQuery({
      ...messageSearch({ ...search, sort: sorts.messages }, allowed.messages),
      subscribed
    }),
    contacts: useInfiniteQuery({ ...contactSearch(term, allowed.contacts), subscribed })
  }

  const kinds = (Object.keys(LABELS) as Kind[]).filter((kind) => allowed[kind])
  const isEmpty = (kind: Kind) => {
    const { isSuccess, isPlaceholderData, data } = results[kind]
    return isSuccess && !isPlaceholderData && !data.pages.some((page) => page.results.length)
  }
  // Until the person picks a tab, the first with something to show is the open one. Contacts have no filters: with
  // one on, they are not what was asked for.
  const kind =
    picked ??
    kinds.find((item) => !isEmpty(item) && !(item === 'contacts' && search.filters)) ??
    kinds[0]
  const hasMore = (item: Kind) => results[item].data?.pages.at(-1)?.has_more
  const countOf = (item: Kind) => {
    const known = results[item].data?.pages.reduce((total, page) => total + page.results.length, 0)
    return hasMore(item) ? `${known}+` : known
  }

  const ready = text.trim().length >= MIN_LENGTH

  if (!kind)
    return (
      <Screen header={<Header title={t('globals.terms.search')} leave="back" />}>
        <Centered>
          <EmptyState icon="lock-outline-rounded" title={t('status.deniedPermission')} />
        </Centered>
      </Screen>
    )

  return (
    <Screen header={<Header title={t('globals.terms.search')} leave="back" />}>
      <View style={styles.top}>
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder={t('globals.terms.search')}
          loading={ready && results[kind].isFetching && !results[kind].isFetchingNextPage}
          autoFocus={!termo}
          style={styles.field}
        />
        {ready ? (
          <Tabs
            items={kinds.map((value) => ({ value, label: LABELS[value], count: countOf(value) }))}
            value={kind}
            onChange={setPicked}
          />
        ) : null}
      </View>
      {ready ? (
        <View key={`${kind} ${term}`} style={styles.list}>
          {kind === 'conversations' ? (
            <ResultList
              query={results.conversations}
              idOf={(item) => item.uuid}
              renderItem={(item) => <ConversationRow item={item} term={term} />}
              header={
                <SearchTools
                  filters={filters}
                  onFilters={setFilters}
                  sorts={['newest', 'oldest', 'started_first', 'started_last']}
                  sort={sorts.conversations}
                  onSort={(conversations) => setSorts({ ...sorts, conversations })}
                />
              }
            />
          ) : kind === 'messages' ? (
            <ResultList
              query={results.messages}
              idOf={(item) => item.uuid}
              renderItem={(item) => <MessageRow item={item} term={term} />}
              header={
                <SearchTools
                  filters={filters}
                  onFilters={setFilters}
                  sorts={['newest', 'oldest']}
                  sort={sorts.messages}
                  onSort={(messages) => setSorts({ ...sorts, messages })}
                />
              }
            />
          ) : (
            <ResultList
              query={results.contacts}
              idOf={(item) => String(item.id)}
              renderItem={(item) => <ContactRow item={item} term={term} />}
              footer={
                hasMore('contacts') ? (
                  <Text color="mutedForeground" align="center" style={styles.footer}>
                    {t('app.search.moreContacts', { count: MAX_CONTACTS })}
                  </Text>
                ) : undefined
              }
            />
          )}
        </View>
      ) : (
        <Centered>
          <EmptyState
            icon="search-rounded"
            title={t('search.minQueryLength', { length: MIN_LENGTH })}
            description={t(allowed.contacts ? 'app.search.hint' : 'search.searchBy')}
          />
        </Centered>
      )}
    </Screen>
  )
}

function ResultList<T>({
  query,
  idOf,
  renderItem,
  header,
  footer
}: {
  query: Results<T>
  idOf: (item: T) => string
  renderItem: (item: T) => ReactElement
  header?: ReactElement
  footer?: ReactElement
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const refreshControl = usePullToRefresh(() => query.refetch())
  const items = itemsOf(query)
  const old = query.isPlaceholderData
  return (
    <FlatList
      data={items}
      keyExtractor={idOf}
      renderItem={({ item, index }) => (
        <View
          style={[
            styles.box,
            index === 0 && styles.boxStart,
            index === items.length - 1 && styles.boxEnd
          ]}
        >
          {renderItem(item)}
        </View>
      )}
      style={old && styles.old}
      pointerEvents={old ? 'none' : 'auto'}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space(4) }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={refreshControl}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetching) void query.fetchNextPage()
      }}
      ListHeaderComponent={
        <>
          {header}
          {items.length && query.isError && !query.isFetchNextPageError ? (
            <View style={styles.note}>
              <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
            </View>
          ) : null}
        </>
      }
      ListEmptyComponent={
        query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.isSuccess && !old ? (
          <EmptyState
            icon="search-off-outline-rounded"
            title={t('globals.messages.noResultsFound')}
            description={t('search.adjustSearchTerms')}
          />
        ) : (
          <Loading text={t('globals.terms.loading')} />
        )
      }
      ListFooterComponent={footer ?? <ListEnd query={query} />}
    />
  )
}

const useStyles = createStyles((colors) => ({
  top: {
    gap: space(3),
    padding: space(4),
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  field: { minHeight: 48 },
  list: { flex: 1 },
  content: { flexGrow: 1, paddingTop: space(4) },
  old: { opacity: 0.6 },
  box: {
    marginHorizontal: space(4),
    borderColor: colors.border,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    backgroundColor: colors.background,
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  boxStart: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md
  },
  boxEnd: { borderBottomLeftRadius: radius.md, borderBottomRightRadius: radius.md },
  note: { marginHorizontal: space(4), marginVertical: space(3) },
  footer: { paddingHorizontal: space(8), paddingVertical: space(4) }
}))
