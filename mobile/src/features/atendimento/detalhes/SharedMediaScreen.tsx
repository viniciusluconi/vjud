import { router, useLocalSearchParams } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, SectionList, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { SharedFile, SharedLink } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { shortDay } from '@/lib/dates'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { linkHost } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Skeleton } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import { documentDetails } from '../conversa/attachments'
import { DocumentIcon } from '../conversa/DocumentCard'
import { Runs } from '../conversa/WhatsAppText'
import { readInline } from '../conversa/whatsappFormat'
import { openShared, senderOf } from './openShared'
import { useSharedMedia } from './queries'
import { byMonth, inRows, splitShared, type Month } from './sharedMedia'
import { SharedTile } from './SharedTile'

const TABS = {
  media: { label: 'conversation.sidebar.mediaTab', empty: 'conversation.sidebar.noMedia' },
  documents: { label: 'conversation.sidebar.docsTab', empty: 'conversation.sidebar.noDocs' },
  links: { label: 'conversation.sidebar.linksTab', empty: 'conversation.sidebar.noLinks' }
} satisfies Record<string, { label: TextKey; empty: TextKey }>

type Tab = keyof typeof TABS

const TILE = 88
const GAP = space(1)
const INSET = space(4)

/** SharedMediaScreen lists what was shared in a conversation: photos and videos, documents and links, by month. */
export function SharedMediaScreen() {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { uuid } = useLocalSearchParams<{ uuid: string }>()
  const [tab, setTab] = useState<Tab>('media')
  const { data, error, isError, refetch } = useSharedMedia(uuid)
  const refreshControl = usePullToRefresh(refetch)
  const shared = data && splitShared(data)

  const room = width - 2 * INSET
  const columns = Math.floor((room + GAP) / (TILE + GAP))
  const size = (room - GAP * (columns - 1)) / columns

  const list = <T,>(
    months: Month<T>[],
    keyOf: (item: T) => string,
    row: (item: T) => ReactNode
  ) => (
    <SectionList
      key={tab}
      sections={months}
      keyExtractor={keyOf}
      renderItem={({ item }) => <>{row(item)}</>}
      renderSectionHeader={({ section }) => <MonthTitle>{section.title}</MonthTitle>}
      stickySectionHeadersEnabled
      refreshControl={refreshControl}
      contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space(4) }}
      ListHeaderComponent={
        isError ? <ErrorNote error={error} onRetry={() => void refetch()} /> : undefined
      }
      ListEmptyComponent={
        <EmptyState icon="photo-library-outline-rounded" title={t(TABS[tab].empty)} />
      }
    />
  )

  return (
    <Screen
      header={
        <Header title={t('conversation.sidebar.sharedMedia')} leave="back" plain>
          <TabBar tab={tab} onChange={setTab} />
        </Header>
      }
    >
      {!shared ? (
        isError ? (
          <Centered>
            <ErrorState error={error} onRetry={() => void refetch()} />
          </Centered>
        ) : (
          <LoadingTiles size={size} columns={columns} />
        )
      ) : tab === 'media' ? (
        list(
          byMonth(shared.media).map(({ title, data: files }) => ({
            title,
            data: inRows(files, columns)
          })),
          ([first]) => first!.attachment.uuid,
          (files) => <TileRow files={files} size={size} media={shared.media} />
        )
      ) : tab === 'documents' ? (
        list(
          byMonth(shared.documents),
          (file) => file.attachment.uuid,
          (file) => (
            <Shared item={file} conversation={uuid}>
              <SharedCard
                leading={<DocumentIcon name={file.attachment.name} />}
                title={file.attachment.name}
                detail={documentDetails(file.attachment)}
                onPress={() => openShared(file, shared.media)}
              />
            </Shared>
          )
        )
      ) : (
        list(
          byMonth(shared.links),
          (link) => `${link.message_uuid} ${link.url}`,
          (link) => (
            <Shared item={link} conversation={uuid}>
              <Link link={link} />
            </Shared>
          )
        )
      )}
    </Screen>
  )
}

/** TabBar is WhatsApp's: three equal tabs, the open one with a line under it. */
function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  const styles = useStyles()
  return (
    <View style={styles.tabs}>
      {(Object.keys(TABS) as Tab[]).map((name) => {
        const open = name === tab
        return (
          <Pressable
            key={name}
            onPress={() => {
              if (open) return
              haptics.selection()
              onChange(name)
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: open }}
            style={[styles.tab, open && styles.tabOpen]}
          >
            <Text
              weight={open ? 'medium' : 'normal'}
              color={open ? 'primary' : 'mutedForeground'}
              numberOfLines={1}
            >
              {t(TABS[name].label)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function MonthTitle({ children }: { children: string }) {
  const styles = useStyles()
  return (
    <View style={styles.month}>
      <Text color="mutedForeground" accessibilityRole="header">
        {children}
      </Text>
    </View>
  )
}

function TileRow({
  files,
  size,
  media
}: {
  files: SharedFile[]
  size: number
  media: SharedFile[]
}) {
  const styles = useStyles()
  return (
    <View style={styles.tiles}>
      {files.map((file) => (
        <SharedTile
          key={file.attachment.uuid}
          file={file}
          size={size}
          onPress={() => openShared(file, media)}
        />
      ))}
    </View>
  )
}

/** Shared is a document or a link with who sent it, when, and the way to its message. */
function Shared({
  item,
  conversation,
  children
}: {
  item: SharedFile | SharedLink
  conversation: string
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={styles.shared}>
      <View style={styles.sender}>
        <Text size="13" weight="medium" color="primary" numberOfLines={1} style={styles.grow}>
          {senderOf(item)}
        </Text>
        <IconButton
          size="icon-sm"
          icon="reply-all-outline-rounded"
          color="mutedForeground"
          label={t('conversation.document.goToMessage')}
          onPress={() => router.dismissTo(routes.conversation(conversation, item.message_uuid))}
        />
      </View>
      {children}
      <Text size="11" color="mutedForeground" align="right" tabular>
        {shortDay(item.created_at)}
      </Text>
    </View>
  )
}

/** SharedCard is a line of the list. A PDF does not show its first page here: each one would come whole. */
function SharedCard({
  leading,
  title,
  detail,
  onPress
}: {
  leading: ReactNode
  title: string
  detail: string
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.leading}>{leading}</View>
      <View style={styles.grow}>
        <Text weight="medium" numberOfLines={2}>
          {title}
        </Text>
        <Text size="13" color="mutedForeground" numberOfLines={1}>
          {detail}
        </Text>
      </View>
    </Pressable>
  )
}

function Link({ link: { url, text } }: { link: SharedLink }) {
  const styles = useStyles()
  return (
    <>
      <SharedCard
        leading={<Icon name="link-outline-rounded" size={20} color="mutedForeground" />}
        title={linkHost(url)}
        detail={url}
        onPress={() => void openLink(url)}
      />
      {text && text !== url ? (
        <Text numberOfLines={3} style={styles.linkText}>
          <Runs runs={readInline(text)} />
        </Text>
      ) : null}
    </>
  )
}

function LoadingTiles({ size, columns }: { size: number; columns: number }) {
  const styles = useStyles()
  return (
    <View
      style={[styles.tiles, styles.loading]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: columns * 3 }, (_, index) => (
        <Skeleton key={index} style={{ width: size, height: size, borderRadius: 8 }} />
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent'
  },
  tabOpen: { borderBottomColor: colors.primary },
  month: {
    paddingHorizontal: INSET,
    paddingTop: space(4),
    paddingBottom: space(1.5),
    backgroundColor: colors.card
  },
  tiles: { flexDirection: 'row', gap: GAP, paddingHorizontal: INSET, paddingBottom: GAP },
  loading: { flexWrap: 'wrap', paddingTop: space(4) },
  shared: { gap: space(1), marginHorizontal: INSET, paddingBottom: space(4) },
  sender: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  grow: { flex: 1, minWidth: 0 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(2),
    borderRadius: 6,
    backgroundColor: withAlpha(colors.foreground, 0.05)
  },
  pressed: { opacity: 0.7 },
  leading: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    backgroundColor: withAlpha(colors.foreground, 0.06)
  },
  linkText: { paddingHorizontal: space(1), paddingTop: space(0.5) }
}))
