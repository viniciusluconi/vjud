import { useLocalSearchParams } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'

import type { SharedFile } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { isVideo } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { useArea } from '@/ui/area'
import { Skeleton } from '@/ui/Card'
import { Tabs } from '@/ui/controls'
import { Glass } from '@/ui/Glass'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { SectionList } from '@/ui/scroll'
import { Loading } from '@/ui/Spinner'
import { Centered, EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { openShared } from './openShared'
import { useSharedMedia } from './queries'
import { byMonth, inRows, splitShared, type Month } from './sharedMedia'
import { SharedDocument, SharedLinkRow } from './SharedRows'
import { SharedTile } from './SharedTile'

const TABS = {
  media: {
    label: 'conversation.sidebar.mediaTab',
    empty: 'conversation.sidebar.noMedia',
    icon: 'photo-library-outline-rounded'
  },
  links: {
    label: 'conversation.sidebar.linksTab',
    empty: 'conversation.sidebar.noLinks',
    icon: 'link-outline-rounded'
  },
  documents: {
    label: 'app.shared.docs',
    empty: 'conversation.sidebar.noDocs',
    icon: 'draft-outline-rounded'
  }
} satisfies Record<string, { label: TextKey; empty: TextKey; icon: IconName }>

type Tab = keyof typeof TABS

/** About as wide as a tile is. */
const TILE = 100
const GAP = 2

/** SharedMediaScreen lists what was shared in a conversation: photos and videos, links and documents, by month. */
export function SharedMediaScreen() {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const { uuid } = useLocalSearchParams<{ uuid: string }>()
  const [tab, setTab] = useState<Tab>('media')
  const { data, error, isError, refetch } = useSharedMedia(uuid)
  const refreshControl = usePullToRefresh(refetch)
  const shared = data && splitShared(data)
  const retry = () => void refetch()

  const columns = Math.round(width / TILE)
  const size = (width - GAP * (columns - 1)) / columns

  const list = <T,>(
    months: Month<T>[],
    total: string,
    keyOf: (item: T) => string,
    row: (item: T) => ReactNode
  ) => (
    <SectionList
      key={tab}
      sections={months}
      keyExtractor={keyOf}
      renderItem={({ item }) => <>{row(item)}</>}
      renderSectionHeader={({ section }) => (
        <Text size="base" weight="semibold" accessibilityRole="header" style={styles.month}>
          {section.title}
        </Text>
      )}
      ItemSeparatorComponent={tab === 'media' ? undefined : Line}
      refreshControl={refreshControl}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        isError ? (
          <View style={styles.error}>
            <ErrorNote error={error} onRetry={retry} />
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        <View style={styles.empty}>
          <EmptyState icon={TABS[tab].icon} title={t(TABS[tab].empty)} />
        </View>
      }
      ListFooterComponent={
        months.length ? (
          <Text color="mutedForeground" align="center" style={styles.total}>
            {total}
          </Text>
        ) : undefined
      }
    />
  )

  return (
    <Screen
      background="background"
      header={
        <Header
          leave="back"
          title={
            // Over photos of any colour, only glass keeps it readable.
            <Glass style={styles.tabs}>
              <Tabs
                fill
                items={(Object.keys(TABS) as Tab[]).map((value) => ({
                  value,
                  label: t(TABS[value].label)
                }))}
                value={tab}
                onChange={setTab}
              />
            </Glass>
          }
        />
      }
    >
      {!shared ? (
        isError ? (
          <Centered>
            <ErrorState error={error} onRetry={retry} />
          </Centered>
        ) : tab === 'media' ? (
          <LoadingTiles size={size} columns={columns} />
        ) : (
          <Loading />
        )
      ) : tab === 'media' ? (
        list(
          byMonth(shared.media).map(({ title, data: files }) => ({
            title,
            data: inRows(files, columns)
          })),
          mediaTotal(shared.media),
          ([first]) => first!.attachment.uuid,
          (files) => (
            <View style={styles.tiles}>
              {files.map((file) => (
                <SharedTile
                  key={file.attachment.uuid}
                  file={file}
                  size={size}
                  onPress={() => openShared(file, shared.media)}
                />
              ))}
            </View>
          )
        )
      ) : tab === 'links' ? (
        list(
          byMonth(shared.links),
          countText('app.shared.links', shared.links.length),
          (link) => `${link.message_uuid} ${link.url}`,
          (link) => <SharedLinkRow link={link} conversation={uuid} />
        )
      ) : (
        list(
          byMonth(shared.documents),
          countText('viajud.count.documents', shared.documents.length),
          (file) => file.attachment.uuid,
          (file) => (
            <SharedDocument
              file={file}
              conversation={uuid}
              onPress={() => openShared(file, shared.media)}
            />
          )
        )
      )}
    </Screen>
  )
}

const countText = (key: TextKey, count: number) => t(key, { count }, count)

/** mediaTotal is what goes after the last photo: "12 fotos, 1 vídeo". */
function mediaTotal(media: SharedFile[]) {
  const videos = media.filter(({ attachment }) => isVideo(attachment)).length
  const photos = media.length - videos
  return [
    photos > 0 && countText('app.shared.photos', photos),
    videos > 0 && countText('app.shared.videos', videos)
  ]
    .filter(Boolean)
    .join(', ')
}

function Line() {
  const styles = useStyles()
  return <View style={styles.line} />
}

function LoadingTiles({ size, columns }: { size: number; columns: number }) {
  const styles = useStyles()
  const { top } = useArea()
  return (
    <View
      style={[styles.tiles, styles.loading, { paddingTop: top + space(12) }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: columns * 4 }, (_, index) => (
        <Skeleton key={index} style={{ width: size, height: size, borderRadius: 0 }} />
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  // In the middle of the screen: there is nothing at the end of the bar to weigh as much as the button that leaves.
  tabs: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 240,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  list: { flexGrow: 1, paddingBottom: space(4) },
  error: { paddingHorizontal: space(4), paddingTop: space(2) },
  empty: { flexGrow: 1, justifyContent: 'center' },
  month: { paddingHorizontal: space(4), paddingTop: space(4), paddingBottom: space(2) },
  tiles: { flexDirection: 'row', gap: GAP, marginBottom: GAP },
  loading: { flexWrap: 'wrap' },
  total: { paddingHorizontal: space(4), paddingVertical: space(5) },
  line: {
    height: 0.5,
    marginLeft: 72,
    marginRight: space(4),
    backgroundColor: colors.input
  }
}))
