import { useInfiniteQuery } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { FlatList, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { closeSwipe, SwipeRow } from '@/features/atendimento/lista/SwipeRow'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { relativeTime } from '@/lib/dates'
import { openFromAnywhere } from '@/navigation/open'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Separator, Skeleton } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { confirm, showMenu } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Spinner } from '@/ui/Spinner'
import { EmptyState, ErrorNote, ErrorState } from '@/ui/states'
import { Text } from '@/ui/Text'
import {
  lookOf,
  markAllRead,
  markRead,
  notificationsOf,
  notificationsQuery,
  remove,
  removeAll,
  targetOf,
  type AppNotification
} from './notifications'
import { PushInvitation } from './PhoneNotices'
import { useUnreadCount } from './unread'

/** NotificationsScreen lists what the person was told about, and opens what each one is about. */
export function NotificationsScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const focused = useIsFocused()
  const query = useInfiniteQuery({ ...notificationsQuery, subscribed: focused })
  const refreshControl = usePullToRefresh(query.refetch)
  const items = notificationsOf(query.data)
  const retry = () => void query.refetch()
  return (
    <Screen
      header={
        <Header
          title={t('globals.terms.notification', 2)}
          leave="back"
          actions={<Actions any={items.length > 0} />}
        />
      }
    >
      <FlatList
        data={items}
        keyExtractor={({ id }) => String(id)}
        refreshControl={refreshControl}
        onScrollBeginDrag={closeSwipe}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage()
        }}
        contentContainerStyle={[styles.page, { paddingBottom: Math.max(insets.bottom, space(6)) }]}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <>
            <PushInvitation />
            {query.isRefetchError ? (
              <View style={styles.note}>
                <ErrorNote error={query.error} onRetry={retry} />
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : query.isError ? (
            <View style={styles.state}>
              <ErrorState error={query.error} onRetry={retry} />
            </View>
          ) : (
            <View style={styles.state}>
              <EmptyState
                icon="notifications-off-outline-rounded"
                title={t('toast.noNotificationsFound')}
              />
            </View>
          )
        }
        renderItem={({ item }) => <NotificationRow item={item} />}
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <View style={styles.more}>
              <Spinner size={20} color="mutedForeground" />
            </View>
          ) : query.isFetchNextPageError ? (
            <View style={styles.note}>
              <ErrorNote error={query.error} onRetry={() => void query.fetchNextPage()} />
            </View>
          ) : undefined
        }
      />
    </Screen>
  )
}

function Actions({ any }: { any: boolean }) {
  const unread = useUnreadCount()
  return (
    <>
      {unread ? (
        <IconButton
          header
          icon="done-all-rounded"
          label={t('globals.messages.markAllAsRead')}
          onPress={() => void markAllRead()}
        />
      ) : null}
      {any ? (
        <IconButton
          header
          icon="delete-outline-rounded"
          label={t('globals.messages.deleteAll')}
          onPress={async () => {
            const sure = await confirm({
              title: t('app.notifications.deleteAllTitle'),
              description: t('app.notifications.deleteAllDescription'),
              action: t('globals.messages.deleteAll'),
              variant: 'destructive'
            })
            if (sure) await removeAll()
          }}
        />
      ) : null}
      <IconButton
        header
        icon="settings-outline-rounded"
        label={t('notification.settings')}
        onPress={() => router.push(routes.notificationSettings())}
      />
    </>
  )
}

function NotificationRow({ item }: { item: AppNotification }) {
  const styles = useStyles()
  const { icon, color } = lookOf(item.notification_type)
  const target = targetOf(item)
  const read = {
    label: t('globals.messages.markAsRead'),
    run: () => void markRead(item.id)
  }
  const erase = {
    label: t('globals.messages.delete'),
    run: () => void remove(item.id)
  }

  const open = () => {
    if (!item.is_read) read.run()
    if (target) openFromAnywhere(target)
  }

  return (
    <SwipeRow
      enabled
      leading={
        item.is_read
          ? []
          : [
              {
                icon: 'check-rounded',
                label: t('app.notifications.read'),
                tone: 'primary',
                run: read.run
              }
            ]
      }
      trailing={[{ ...erase, icon: 'delete-outline-rounded', tone: 'destructive' }]}
    >
      <Pressable
        onPress={open}
        onLongPress={() =>
          void showMenu({
            title: item.title,
            items: [
              !item.is_read && { label: read.label, icon: 'check-rounded', onPress: read.run },
              {
                label: erase.label,
                icon: 'delete-outline-rounded',
                destructive: true,
                onPress: erase.run
              }
            ]
          })
        }
        accessibilityRole="button"
        accessibilityLabel={[
          item.is_read ? '' : t('app.notifications.unread'),
          item.title,
          item.body,
          relativeTime(item.created_at)
        ]
          .filter(Boolean)
          .join('. ')}
        accessibilityActions={[
          ...(item.is_read ? [] : [{ name: 'read', label: read.label }]),
          { name: 'erase', label: erase.label }
        ]}
        onAccessibilityAction={({ nativeEvent }) =>
          nativeEvent.actionName === 'read' ? read.run() : erase.run()
        }
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <Icon name={icon} size={20} color={color} style={styles.icon} />
        <View style={styles.text}>
          <Text
            weight={item.is_read ? 'normal' : 'medium'}
            color={item.is_read ? 'mutedForeground' : 'foreground'}
          >
            {item.title}
          </Text>
          {item.body ? (
            <Text color="mutedForeground" numberOfLines={2}>
              {item.body}
            </Text>
          ) : null}
          <Text size="xs" color="mutedForeground" style={styles.age}>
            {relativeTime(item.created_at)}
          </Text>
        </View>
      </Pressable>
    </SwipeRow>
  )
}

const LOADING_ROWS = 8

function Loading() {
  const styles = useStyles()
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: LOADING_ROWS }, (_, index) => (
        <View key={index} style={styles.row}>
          <Skeleton style={styles.circle} />
          <View style={[styles.text, styles.bars]}>
            <Skeleton style={[styles.bar, index % 2 ? styles.long : styles.longer]} />
            <Skeleton style={[styles.bar, styles.half]} />
          </View>
        </View>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  page: { flexGrow: 1 },
  note: { padding: space(4) },
  state: { flex: 1, justifyContent: 'center' },
  more: { alignItems: 'center', paddingVertical: space(4) },
  row: {
    flexDirection: 'row',
    gap: space(3),
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    backgroundColor: colors.card
  },
  pressed: { backgroundColor: colors.chatHover },
  icon: { marginTop: 1 },
  text: { flex: 1, gap: space(0.5) },
  age: { opacity: 0.8 },
  circle: { width: 28, height: 28, borderRadius: 14 },
  bars: { gap: space(2), paddingVertical: space(0.5) },
  bar: { height: 12 },
  long: { width: '75%' },
  longer: { width: '82%' },
  half: { width: '50%' }
}))
