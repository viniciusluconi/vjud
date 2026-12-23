import { useInfiniteQuery } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { View } from 'react-native'

import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Header } from '@/ui/Header'
import { confirm, showMenu } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { FlatList } from '@/ui/scroll'
import { EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { closeSwipe } from '@/ui/SwipeRow'
import { LoadingRows, NotificationRow } from './NotificationRow'
import { markAllRead, notificationsOf, notificationsQuery, removeAll } from './notifications'
import { PushInvitation } from './PhoneNotices'
import { useUnreadCount } from './unread'

/** NotificationsScreen lists what the person was told about, and opens what each one is about. */
export function NotificationsScreen() {
  const styles = useStyles()
  const focused = useIsFocused()
  const query = useInfiniteQuery({ ...notificationsQuery, subscribed: focused })
  const refreshControl = usePullToRefresh(query.refetch)
  const items = notificationsOf(query.data)
  const retry = () => void query.refetch()
  return (
    <Screen
      background="background"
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
        contentContainerStyle={styles.page}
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
            <LoadingRows />
          ) : (
            <View style={styles.state}>
              {query.isError ? (
                <ErrorState error={query.error} onRetry={retry} />
              ) : (
                <EmptyState
                  icon="notifications-off-outline-rounded"
                  title={t('toast.noNotificationsFound')}
                />
              )}
            </View>
          )
        }
        renderItem={({ item }) => <NotificationRow item={item} />}
        ListFooterComponent={<ListEnd query={query} />}
      />
    </Screen>
  )
}

const openSettings = () => router.navigate(routes.notificationSettings())

async function askToRemoveAll() {
  const sure = await confirm({
    title: t('app.notifications.deleteAllTitle'),
    description: t('app.notifications.deleteAllDescription'),
    action: t('globals.messages.deleteAll'),
    variant: 'destructive'
  })
  if (sure) await removeAll()
}

function Actions({ any }: { any: boolean }) {
  const unread = useUnreadCount()
  return (
    <>
      {unread ? (
        <IconButton
          header
          icon="check-circle-outline-rounded"
          label={t('globals.messages.markAllAsRead')}
          onPress={() => void markAllRead()}
        />
      ) : null}
      {any ? (
        <IconButton
          header
          icon="more-horiz-rounded"
          label={t('globals.messages.moreActions')}
          onPress={() =>
            void showMenu({
              items: [
                {
                  label: t('notification.settings'),
                  icon: 'settings-outline-rounded',
                  onPress: openSettings
                },
                'separator',
                {
                  label: t('globals.messages.deleteAll'),
                  icon: 'delete-outline-rounded',
                  destructive: true,
                  onPress: () => void askToRemoveAll()
                }
              ]
            })
          }
        />
      ) : (
        // With nothing to delete there is only one thing left for the menu.
        <IconButton
          header
          icon="settings-outline-rounded"
          label={t('notification.settings')}
          onPress={openSettings}
        />
      )}
    </>
  )
}

const useStyles = createStyles(() => ({
  page: { flexGrow: 1, paddingBottom: space(6) },
  note: { paddingHorizontal: space(4), paddingBottom: space(3) },
  state: { flex: 1, justifyContent: 'center' }
}))
