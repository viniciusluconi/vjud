import { router, useLocalSearchParams, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Keyboard, Pressable, ScrollView, View } from 'react-native'

import type { SearchSort } from '@/api/types/atendimento'
import { useScreenQuery } from '@/api/useScreenQuery'
import { chatQuery } from '@/features/juno/chat'
import { JunoRow } from '@/features/juno/JunoRow'
import { isFoundBy } from '@/features/juno/messages'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { useNetwork } from '@/realtime/network'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Chip } from '@/ui/controls'
import { Header } from '@/ui/Header'
import { HeaderSearch } from '@/ui/HeaderSearch'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { SectionList } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { closeSwipe } from '@/ui/SwipeRow'
import { Text } from '@/ui/Text'
import { ConversationRow } from '../lista/ConversationRow'
import { FILTER_ROOM, FilterButton } from '../lista/FilterButton'
import type { RowItem } from '../lista/listData'
import { ListMessage } from '../lista/ListStates'
import { useRowExtras } from '../lista/useRowExtras'
import { ActiveFilters } from './ActiveFilters'
import { countFilters, filtersParam, NO_FILTERS, type SearchFilters } from './filters'
import { chooseFilters } from './FilterSheet'
import { MAX_CONTACTS, MIN_LENGTH } from './queries'
import { RecentConversations } from './RecentConversations'
import { ContactRow, MessageRow } from './results'
import { TypedNumberRows, useTypedNumber } from './TypedNumber'
import { useKinds, useSearch, type Kind, type Results } from './useSearch'

const NAMES: Record<Kind, string> = {
  conversations: t('globals.terms.conversation', 2),
  contacts: t('globals.terms.contact', 2),
  messages: t('globals.terms.message', 2)
}
/** How many of a kind there are while others come after it. */
const FEW = 5

/** SearchScreen looks for a conversation, a contact or a message, from the lists or a link. */
export function SearchScreen() {
  const kinds = useKinds()
  if (kinds.length) return <Search kinds={kinds} />
  return (
    <Screen
      background="background"
      header={<Header title={t('globals.terms.search')} leave="back" />}
    >
      <Centered>
        <EmptyState icon="lock-outline-rounded" title={t('status.deniedPermission')} />
      </Centered>
    </Screen>
  )
}

function open(href: Href) {
  // It would open under the keyboard.
  Keyboard.dismiss()
  router.navigate(href)
}
const openConversation = (row: RowItem) => open(routes.conversation(row.uuid))

/** Something in the list, drawn by its kind. */
interface Item {
  key: string
  node: ReactNode
}

function Search({ kinds }: { kinds: Kind[] }) {
  const styles = useStyles()
  const { termo = '' } = useLocalSearchParams<{ termo?: string }>()
  const [text, setText] = useState(termo)
  const [chosen, setChosen] = useState<Kind | null>(null)
  const [filters, setFilters] = useState(NO_FILTERS)
  const typed = text.trim()
  const { isLong, isReading, refresh, results } = useSearch(typed, filters, kinds)
  const extras = useRowExtras()
  const refreshControl = usePullToRefresh(refresh)

  // Contacts have no filters: with one on, they are not what was asked for.
  const only = chosen ?? (kinds.length === 1 ? kinds[0]! : null)
  const shown = only
    ? [only]
    : kinds.filter((kind) => kind !== 'contacts' || !filtersParam(filters))
  const number = useTypedNumber(typed, shown.includes('contacts'))
  // The one with Juno is only here in the phone: the server's search does not know it, and no filter is about it.
  const juno = useScreenQuery(chatQuery).data?.messages.at(-1)
  const hasJuno = juno && !filtersParam(filters) && isFoundBy(typed, juno)
  const items: Record<Kind, Item[]> = {
    conversations: [
      ...(hasJuno
        ? [
            {
              key: juno.uuid,
              node: <JunoRow message={juno} today={extras.today} term={typed} />
            }
          ]
        : []),
      ...results.conversations.items.map((row) => ({
        key: row.uuid,
        node: (
          <ConversationRow row={row} {...extras.of(row)} term={typed} onPress={openConversation} />
        )
      }))
    ],
    contacts: results.contacts.items.map((item) => ({
      key: `contact ${item.id}`,
      node: <ContactRow item={item} term={typed} onPress={() => open(routes.contact(item.id))} />
    })),
    messages: results.messages.items.map((item) => ({
      key: `message ${item.uuid}`,
      node: (
        <MessageRow
          item={item}
          term={typed}
          today={extras.today}
          onPress={() => open(routes.conversation(item.conversation_uuid, item.uuid))}
        />
      )
    }))
  }
  // When nothing could be read, or there is no connection, it is said once and not in each kind.
  const online = useNetwork((state) => state.online)
  const failed = shown.filter((kind) => results[kind].error)
  const isSaidOnce = failed.length === shown.length || !online
  const failure = isSaidOnce && failed.length ? results[failed[0]!].error : null
  // The last one with something goes on as the list is scrolled, and the others only begin.
  const lastKind = shown.findLast((kind) => !results[kind].isEmpty) ?? shown[0]!
  const last = results[lastKind]
  const sections = shown.flatMap((kind) => {
    const { hasMore, error, query } = results[kind]
    const isWhole = kind === lastKind || !isLong
    const found = isWhole ? items[kind] : items[kind].slice(0, FEW)
    const note = error && !failure && (
      <View style={styles.note}>
        <ErrorNote error={error} onRetry={() => void query.refetch()} />
      </View>
    )
    const data = note ? [...found, { key: `error ${kind}`, node: note }] : found
    const hasOthers = !isWhole && (hasMore || found.length < items[kind].length)
    return data.length ? [{ kind, data, hasOthers }] : []
  })

  return (
    <Screen
      background="background"
      header={
        <Header
          leave="back"
          title={
            <HeaderSearch
              value={text}
              onChangeText={setText}
              loading={isReading || number.isReading}
              // Already with something to look for, the results come first.
              autoFocus={!termo}
            />
          }
        />
      }
    >
      <SectionList
        testID="busca"
        sections={sections}
        keyExtractor={({ key }) => key}
        renderItem={({ item }) => <>{item.node}</>}
        renderSectionHeader={({ section: { kind, hasOthers } }) =>
          only ? null : (
            <View style={styles.head}>
              <Text size="lg" weight="semibold" accessibilityRole="header" style={styles.name}>
                {NAMES[kind]}
              </Text>
              {hasOthers ? (
                <Pressable
                  onPress={() => setChosen(kind)}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('globals.messages.showMore')}: ${NAMES[kind]}`}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Text weight="semibold" color="primary">
                    {t('globals.messages.showMore')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        stickySectionHeadersEnabled={false}
        // The beginning of each kind, titles included.
        initialNumToRender={16}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={isLong ? refreshControl : undefined}
        onScrollBeginDrag={closeSwipe}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (last.hasMore && last.query.hasNextPage && !last.query.isFetching)
            void last.query.fetchNextPage()
        }}
        ListHeaderComponent={
          <>
            <Kinds
              kinds={kinds}
              only={only}
              isLong={isLong}
              results={results}
              onChoose={setChosen}
              filters={filters}
              onFilters={setFilters}
            />
            {number.found ? <TypedNumberRows found={number.found} onGo={open} /> : null}
          </>
        }
        ListEmptyComponent={
          !typed ? (
            <View>
              <RecentConversations onPress={(uuid) => open(routes.conversation(uuid))} />
              <Hint />
            </View>
          ) : !isLong ? (
            <View style={styles.message}>
              <ListMessage text={t('search.minQueryLength', { length: MIN_LENGTH })} />
            </View>
          ) : failure ? (
            <ErrorState error={failure} onRetry={() => void refresh()} />
          ) : isReading || number.isReading ? (
            <Loading />
          ) : number.found ? undefined : (
            <View style={styles.message}>
              <ListMessage
                text={t('globals.messages.noResultsFor', { query: typed })}
                action={
                  countFilters(filters)
                    ? {
                        label: t('globals.messages.clearFilters'),
                        onPress: () => setFilters(NO_FILTERS)
                      }
                    : undefined
                }
              />
            </View>
          )
        }
        ListFooterComponent={
          !sections.length ? undefined : !isLong ? (
            <Text size="xs" color="mutedForeground" align="center" style={styles.footer}>
              {t('app.search.fromThree', { length: MIN_LENGTH })}
            </Text>
          ) : failure && !online ? (
            <Text size="xs" color="mutedForeground" align="center" style={styles.footer}>
              {t('app.search.offline')}
            </Text>
          ) : failure ? (
            <View style={styles.note}>
              <ErrorNote error={failure} onRetry={() => void refresh()} />
            </View>
          ) : lastKind === 'contacts' && last.hasMore ? (
            <Text size="xs" color="mutedForeground" align="center" style={styles.footer}>
              {t('app.search.moreContacts', { count: MAX_CONTACTS })}
            </Text>
          ) : (
            <ListEnd query={last.query} />
          )
        }
      />
    </Screen>
  )
}

/** Hint says what can be looked for, while nothing was typed. */
function Hint() {
  const styles = useStyles()
  const canFindContacts = useCan('contacts:read')
  return (
    <Text size="xs" color="mutedForeground" style={styles.hint}>
      {t(canFindContacts ? 'app.search.hint' : 'search.searchBy')}
    </Text>
  )
}

const SORTS: SearchSort[] = ['newest', 'oldest', 'started_first', 'started_last']
/** The server puts messages in no other order. */
const MESSAGE_SORTS = SORTS.slice(0, 2)

/** Kinds chooses one kind of result, among the ones there are, and has the filters at its end. */
function Kinds({
  kinds,
  only,
  isLong,
  results,
  onChoose,
  filters,
  onFilters
}: {
  kinds: Kind[]
  only: Kind | null
  isLong: boolean
  results: Record<Kind, Results<unknown>>
  onChoose: (kind: Kind | null) => void
  filters: SearchFilters
  onFilters: (filters: SearchFilters) => void
}) {
  const styles = useStyles()
  const count = countFilters(filters)
  const label = t('globals.terms.filter', 2)
  const hasFilters = only !== 'contacts'
  return (
    <View style={styles.top}>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollsToTop={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.chips, hasFilters && styles.beforeFilter]}
        >
          {kinds.map((kind) => {
            const { items, hasMore, isEmpty } = results[kind]
            if (isLong && isEmpty && kind !== only) return null
            return (
              <Chip
                key={kind}
                label={NAMES[kind]}
                count={isLong && items.length ? `${items.length}${hasMore ? '+' : ''}` : undefined}
                active={kind === only}
                onPress={() => onChoose(kind === only ? null : kind)}
              />
            )
          })}
        </ScrollView>
        {hasFilters ? (
          <FilterButton
            label={count ? `${label}, ${count}` : label}
            isOn={count > 0}
            onPress={async () => {
              Keyboard.dismiss()
              const sorts = only === 'messages' ? MESSAGE_SORTS : SORTS
              const chosen = await chooseFilters(filters, sorts)
              if (chosen) onFilters(chosen)
            }}
          />
        ) : null}
      </View>
      {hasFilters ? <ActiveFilters filters={filters} onChange={onFilters} /> : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  list: { flexGrow: 1, paddingBottom: space(2) },
  top: { paddingTop: 6, paddingBottom: space(1) },
  chips: { minHeight: 32, gap: space(2), paddingHorizontal: space(4) },
  beforeFilter: { paddingRight: FILTER_ROOM },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space(3),
    paddingHorizontal: space(4),
    paddingTop: space(4)
  },
  name: { flex: 1 },
  pressed: { opacity: 0.6 },
  note: { paddingHorizontal: space(4), paddingVertical: space(3) },
  // Over the keyboard, also on a small phone.
  message: { minHeight: 200 },
  hint: { paddingHorizontal: space(4), paddingTop: space(4) },
  footer: { paddingHorizontal: space(8), paddingVertical: space(5) }
}))
