import { useInfiniteQuery } from '@tanstack/react-query'
import { useIsFocused } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { queryClient } from '@/api/queries'
import type { SharedItem } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { useToday } from '@/lib/clock'
import { haptics } from '@/lib/haptics'
import { useDebounced } from '@/lib/useDebounced'
import { useCan } from '@/session/store'
import { groupByPeriod, linkTitle, sentAt, sharedItemKey } from '@/shared/atendimento'
import { createStyles, greyFill, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Tabs } from '@/ui/controls'
import { Glass } from '@/ui/Glass'
import { Header } from '@/ui/Header'
import { SearchField } from '@/ui/Input'
import { showMenu, WithMenu } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { SectionList } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { Text } from '@/ui/Text'
import { documentDetails } from '../atendimento/conversa/attachments'
import { DocumentIcon } from '../atendimento/conversa/DocumentCard'
import { senderOf } from '../atendimento/detalhes/openShared'
import { inRows } from '../atendimento/detalhes/sharedMedia'
import { FileRow } from '../atendimento/detalhes/SharedRows'
import { SharedTile } from '../atendimento/detalhes/SharedTile'
import { LoadingTiles, TileRow, useTiles } from '../atendimento/detalhes/Tiles'
import { goTo, menuOf, openItem } from './actions'
import { sharedItemsQuery, type SharedKind, type SharedSearch } from './queries'
import { SelectionBar, SelectionHeader } from './Selection'

const KINDS = {
  media: { label: 'mediaHub.tab.media', icon: 'photo-library-outline-rounded' },
  docs: { label: 'app.shared.docs', icon: 'draft-outline-rounded' },
  links: { label: 'mediaHub.tab.links', icon: 'link-outline-rounded' }
} satisfies Record<SharedKind, { label: TextKey; icon: IconName }>

const SORTS = ['newest', 'oldest', 'largest'] as const
const SENDERS = [
  { value: '', label: 'mediaHub.sender.all' },
  { value: 'me', label: 'mediaHub.sender.me' },
  { value: 'others', label: 'mediaHub.sender.others' }
] satisfies { value: SharedSearch['sentBy']; label: TextKey }[]

const NONE: SharedItem[] = []
type Selected = ReadonlyMap<string, SharedItem>

/** MediaHubScreen lists what was shared in every conversation: photos and videos, documents and links. */
export function MediaHubScreen() {
  const styles = useStyles()
  const today = useToday()
  const canWrite = useCan('messages:write')
  const { columns, size } = useTiles()
  const [kind, setKind] = useState<SharedKind>('media')
  const [text, setText] = useState('')
  const [sentBy, setSentBy] = useState<SharedSearch['sentBy']>('')
  const [order, setOrder] = useState<SharedSearch['sort']>('newest')
  /** Null while nothing is being chosen. */
  const [selected, setSelected] = useState<Selected | null>(null)

  const typed = text.trim()
  const later = useDebounced(typed)
  // Clearing the search does not wait.
  const term = typed && later
  // Links have no size.
  const sort = kind === 'links' && order === 'largest' ? 'newest' : order
  const options = sharedItemsQuery({ kind, term, sentBy, sort })
  const query = useInfiniteQuery({ ...options, subscribed: useIsFocused() })
  const items = query.data?.pages.flatMap(({ results }) => results) ?? NONE
  const retry = () => void query.refetch()
  const refreshControl = usePullToRefresh(() => {
    // Only the first page; the others come again as the list goes down.
    queryClient.setQueryData(
      options.queryKey,
      (data) => data && { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) }
    )
    return query.refetch()
  })

  const periods =
    sort === 'largest'
      ? [{ key: 'all', title: '', range: '', items }]
      : groupByPeriod(items, {
          now: today,
          locale: 'pt-BR',
          yesterday: t('globals.terms.yesterday'),
          lastWeek: t('mediaHub.lastWeek')
        })
  const sections = periods
    .filter((period) => period.items.length)
    .map(({ items: listed, ...period }) => ({
      ...period,
      data: inRows(listed, kind === 'media' ? columns : 1)
    }))

  const toggle = (item: SharedItem) => {
    haptics.selection()
    setSelected((before) => {
      const after = new Map(before)
      if (!after.delete(sharedItemKey(item))) after.set(sharedItemKey(item), item)
      return after
    })
  }
  const leaveSelection = () => setSelected(null)
  /** What a tile and a row take, for one of the items. */
  const itemProps = (item: SharedItem) => ({
    item,
    selected: selected ? selected.has(sharedItemKey(item)) : undefined,
    canWrite,
    onPress: () => (selected ? toggle(item) : openItem(item, items)),
    onSelect: () => setSelected(new Map([[sharedItemKey(item), item]]))
  })

  const openOptions = () =>
    showMenu({
      items: [
        {
          label: t('globals.terms.select'),
          icon: 'check-box-outline-rounded',
          disabled: !items.length,
          onPress: () => setSelected(new Map())
        },
        { heading: t('mediaHub.sortBy') },
        ...SORTS.filter((value) => value !== 'largest' || kind !== 'links').map((value) => ({
          label: t(`mediaHub.sort.${value}`),
          checked: value === sort,
          onPress: () => setOrder(value)
        })),
        { heading: t('mediaHub.sentBy') },
        ...SENDERS.map(({ value, label }) => ({
          label: t(label),
          checked: value === sentBy,
          onPress: () => setSentBy(value)
        }))
      ]
    })

  return (
    <Screen
      background="background"
      header={
        selected ? (
          <SelectionHeader items={[...selected.values()]} onLeave={leaveSelection} />
        ) : (
          <Header
            leave="back"
            title={
              // Over photos of any colour, only glass keeps it readable.
              <Glass style={styles.tabs}>
                <Tabs
                  fill
                  items={(Object.keys(KINDS) as SharedKind[]).map((value) => ({
                    value,
                    label: t(KINDS[value].label)
                  }))}
                  value={kind}
                  onChange={setKind}
                />
              </Glass>
            }
            actions={
              <IconButton
                header
                icon="more-horiz-rounded"
                label={t('globals.messages.moreActions')}
                color={sentBy || sort !== 'newest' ? 'primary' : undefined}
                onPress={() => void openOptions()}
              />
            }
          />
        )
      }
      footer={
        selected ? (
          <SelectionBar
            kind={kind}
            items={[...selected.values()]}
            canWrite={canWrite}
            onDone={leaveSelection}
          />
        ) : undefined
      }
    >
      <SectionList
        // Each kind begins at its top.
        key={kind}
        testID="midias-de-todas"
        sections={sections}
        keyExtractor={([first]) => sharedItemKey(first!)}
        renderItem={({ item: row }) => (
          // Results of the last search, while the new ones do not arrive.
          <View style={query.isPlaceholderData && styles.old}>
            {kind === 'media' ? (
              <TileRow>
                {row.map((item) => (
                  <Tile key={sharedItemKey(item)} {...itemProps(item)} size={size} />
                ))}
              </TileRow>
            ) : (
              <ItemRow {...itemProps(row[0]!)} today={today} />
            )}
          </View>
        )}
        renderSectionHeader={({ section: { title, range } }) =>
          title ? (
            <View style={styles.period} accessible accessibilityRole="header">
              <Text size="base" weight="semibold">
                {title.charAt(0).toUpperCase() + title.slice(1)}
              </Text>
              <Text size="xs" color="mutedForeground">
                {range}
              </Text>
            </View>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        ItemSeparatorComponent={kind === 'media' ? undefined : Line}
        refreshControl={refreshControl}
        onEndReachedThreshold={1}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage()
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.top}>
            <SearchField
              value={text}
              onChangeText={setText}
              loading={typed !== term || query.isPlaceholderData}
              placeholder={t('mediaHub.searchPlaceholder')}
            />
            {query.data && query.isError && !query.isFetchNextPageError ? (
              <ErrorNote error={query.error} onRetry={retry} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          query.data ? (
            <EmptyState
              icon={KINDS[kind].icon}
              title={t(term ? 'mediaHub.noResults' : `mediaHub.empty.${kind}`)}
              description={term || sentBy ? t('mediaHub.noResultsHint') : undefined}
            />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={retry} />
          ) : kind === 'media' ? (
            <LoadingTiles inList />
          ) : (
            <Loading />
          )
        }
        ListFooterComponent={<ListEnd query={query} />}
      />
    </Screen>
  )
}

interface ItemProps {
  item: SharedItem
  /** While several are being chosen: whether this one is. */
  selected?: boolean
  canWrite: boolean
  onPress: () => void
  /** Begins to choose several, with this one. */
  onSelect: () => void
}

function Tile({ item, selected, canWrite, onPress, onSelect, size }: ItemProps & { size: number }) {
  const { attachment } = item
  if (!attachment) return null
  const tile = (onLongPress?: () => void) => (
    <SharedTile
      file={attachment}
      size={size}
      author={senderOf(item)}
      selected={selected}
      onPress={onPress}
      onLongPress={onLongPress}
    />
  )
  // A menu would open while they are being chosen.
  if (selected !== undefined) return tile()
  return <WithMenu items={menuOf(item, canWrite, onSelect)}>{tile}</WithMenu>
}

/** ItemRow is a document or a link, with what came with it. */
function ItemRow({
  item,
  selected,
  canWrite,
  onPress,
  onSelect,
  today
}: ItemProps & { today: Date }) {
  const styles = useStyles()
  const { attachment, url, text } = item
  const sent = sentAt(item.created_at, {
    now: today,
    locale: 'pt-BR',
    today: t('globals.terms.today'),
    yesterday: t('globals.terms.yesterday')
  })
  // A message that is only the link has nothing else to say.
  const said = text.trim() === url ? '' : text.trim()
  const row = (onLongPress?: () => void) => (
    <FileRow
      leading={
        attachment ? (
          <DocumentIcon name={attachment.name} />
        ) : (
          <View style={styles.link}>
            <Icon name="link-outline-rounded" size={20} color="mutedForeground" />
          </View>
        )
      }
      title={attachment ? attachment.name : linkTitle(item.url)}
      detail={attachment ? documentDetails(attachment) : item.url}
      said={said}
      sent={[senderOf(item), sent && t('conversation.document.sentAt', sent)]
        .filter(Boolean)
        .join(' • ')}
      selected={selected}
      onPress={onPress}
      onLongPress={onLongPress}
      onShow={() => goTo(item)}
    >
      {said ? <Text numberOfLines={2}>{said}</Text> : null}
    </FileRow>
  )
  if (selected !== undefined) return row()
  return (
    <WithMenu items={menuOf(item, canWrite, onSelect)} surface="background">
      {row}
    </WithMenu>
  )
}

function Line() {
  const styles = useStyles()
  return <View style={styles.line} />
}

const useStyles = createStyles((colors) => ({
  tabs: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 260,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  list: { flexGrow: 1, paddingBottom: space(4) },
  top: { gap: space(2), paddingHorizontal: space(4), paddingBottom: space(3) },
  period: { paddingHorizontal: space(4), paddingTop: space(4), paddingBottom: space(2) },
  old: { opacity: 0.5 },
  link: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  },
  line: { height: 0.5, marginLeft: 72, marginRight: space(4), backgroundColor: colors.border }
}))
