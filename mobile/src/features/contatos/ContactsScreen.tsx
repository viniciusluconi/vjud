import { useInfiniteQuery } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { useState } from 'react'
import { FlatList, Keyboard, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Badge } from '@/ui/Badge'
import { Button, IconButton } from '@/ui/Button'
import { Card, Skeleton } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { SearchField } from '@/ui/Input'
import { showMenu } from '@/ui/menus'
import { PressableCard, usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { Centered, EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { Text } from '@/ui/Text'
import { contactsQuery, MIN_TERM, type ContactListItem, type ContactOrder } from './queries'

/** ContactsScreen lists everyone the office talks to. */
export function ContactsScreen() {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const canCreate = useCan('contacts:write')
  const canOpen = useCan('contacts:read')
  const [text, setText] = useState('')
  const [order, setOrder] = useState<ContactOrder>({
    field: 'users.created_at',
    direction: 'desc'
  })
  const options = contactsQuery(useDebounced(text), order)
  const query = useInfiniteQuery({ ...options, subscribed: useIsFocused() })
  const refreshControl = usePullToRefresh(() => {
    // Only the first page; the others come again as the list goes down.
    queryClient.setQueryData(options.queryKey, (data) => data && firstPage(data))
    return query.refetch()
  })
  const contacts = query.data && unique(query.data.pages.flatMap((page) => page.results))
  const typed = text.trim().length

  return (
    <Screen
      header={
        <Header
          title={t('contact.allContacts')}
          leave="back"
          actions={
            canCreate ? (
              <Button
                size="sm"
                label={t('contact.new')}
                onPress={() => router.navigate(routes.newContact())}
                style={styles.create}
              />
            ) : null
          }
        />
      }
    >
      <View style={styles.toolbar}>
        <View style={styles.tools}>
          <SearchField
            value={text}
            onChangeText={setText}
            loading={query.isPlaceholderData}
            placeholder={t('globals.messages.searchByNameEmailOrPhone')}
            style={styles.grow}
          />
          <IconButton
            variant="outline"
            size="icon-sm"
            icon="sort-outline-rounded"
            color="mutedForeground"
            label={t('globals.messages.sortBy')}
            onPress={() => chooseOrder(order, setOrder)}
          />
        </View>
        {typed > 0 && typed < MIN_TERM ? (
          <Text size="xs" color="mutedForeground">
            {t('search.minQueryLength', { length: MIN_TERM })}
          </Text>
        ) : null}
      </View>
      {!contacts ? (
        query.isError ? (
          <Centered>
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </Centered>
        ) : (
          <LoadingList />
        )
      ) : (
        <FlatList
          testID="contatos"
          data={contacts}
          keyExtractor={({ id }) => String(id)}
          renderItem={({ item }) => <ContactCard contact={item} canOpen={canOpen} />}
          refreshControl={refreshControl}
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetching && !query.isError) void query.fetchNextPage()
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + space(6) },
            query.isPlaceholderData && styles.old
          ]}
          ListHeaderComponent={
            query.isError && !query.isFetchNextPageError ? (
              <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
            ) : undefined
          }
          ListEmptyComponent={
            <EmptyState icon="person-search-outline-rounded" title={t('contact.noContactsFound')} />
          }
          ListFooterComponent={<ListEnd query={query} />}
        />
      )}
    </Screen>
  )
}

const firstPage = <T extends { pages: unknown[]; pageParams: unknown[] }>(data: T) => ({
  ...data,
  pages: data.pages.slice(0, 1),
  pageParams: data.pageParams.slice(0, 1)
})

/** The pages move while contacts are created, and one may come in two of them. */
const unique = (contacts: ContactListItem[]) => [
  ...new Map(contacts.map((contact) => [contact.id, contact])).values()
]

function chooseOrder(order: ContactOrder, onChange: (order: ContactOrder) => void) {
  const entry = (label: string, change: Partial<ContactOrder>) => ({
    label,
    checked: Object.entries(change).every(([key, value]) => order[key as 'field'] === value),
    onPress: () => onChange({ ...order, ...change })
  })
  void showMenu({
    title: t('globals.messages.sortBy'),
    items: [
      entry(t('globals.terms.createdAt'), { field: 'users.created_at' }),
      entry(t('globals.terms.email'), { field: 'users.email' }),
      'separator',
      entry(t('globals.terms.ascending'), { direction: 'asc' }),
      entry(t('globals.terms.descending'), { direction: 'desc' })
    ]
  })
}

function ContactCard({ contact, canOpen }: { contact: ContactListItem; canOpen: boolean }) {
  const styles = useStyles()
  const name = fullName(contact)
  return (
    <PressableCard
      onPress={
        canOpen
          ? () => {
              // Found by a search, the page would open under the keyboard.
              Keyboard.dismiss()
              router.navigate(routes.contact(contact.id))
            }
          : undefined
      }
      style={styles.card}
    >
      <View style={styles.photo}>
        <Avatar name={name} uri={contact.avatar_url} size={38} />
      </View>
      <View style={styles.details}>
        <View style={styles.name}>
          <Text weight="semibold" numberOfLines={1} style={styles.shrink}>
            {name}
          </Text>
          <Badge
            small
            variant="secondary"
            label={t(contact.type === 'visitor' ? 'contact.type.visitor' : 'contact.type.contact')}
          />
          {contact.enabled ? null : (
            <Badge small variant="destructive" label={t('globals.terms.blocked')} />
          )}
        </View>
        {contact.email ? (
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {contact.email}
          </Text>
        ) : null}
        {contact.external_user_id ? (
          <View style={styles.external}>
            <Icon name="id-card-outline-rounded" size={12} color="mutedForeground" />
            <Text
              size="xs"
              color="mutedForeground"
              numberOfLines={1}
              accessibilityLabel={`${t('globals.terms.contactExternalId')}: ${contact.external_user_id}`}
              style={styles.shrink}
            >
              {contact.external_user_id}
            </Text>
          </View>
        ) : null}
      </View>
    </PressableCard>
  )
}

const PLACEHOLDERS = 8

function LoadingList() {
  const styles = useStyles()
  return (
    <View
      style={styles.list}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: PLACEHOLDERS }, (_, index) => (
        <Card key={index} flush>
          <View style={styles.card}>
            <Skeleton style={styles.photoSkeleton} />
            <View style={styles.lines}>
              <Skeleton style={{ height: 12, width: 160 }} />
              <Skeleton style={{ height: 12, width: 140 }} />
            </View>
          </View>
        </Card>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  // In line with the list below it.
  create: { marginRight: space(2) },
  toolbar: {
    gap: space(2),
    paddingHorizontal: space(4),
    paddingTop: space(4),
    paddingBottom: space(3)
  },
  tools: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  grow: { flex: 1 },
  list: { gap: space(4), paddingHorizontal: space(4), paddingTop: space(1) },
  /** Results of the last search, while the new ones do not arrive. */
  old: { opacity: 0.6 },
  next: { alignItems: 'center', paddingVertical: space(2) },
  card: { flexDirection: 'row', alignItems: 'center', gap: space(4), padding: space(4) },
  photo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border
  },
  photoSkeleton: { width: 40, height: 40, borderRadius: 20 },
  details: { flex: 1, minWidth: 0, gap: space(1) },
  name: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  shrink: { flexShrink: 1 },
  external: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  lines: { gap: space(2) }
}))
