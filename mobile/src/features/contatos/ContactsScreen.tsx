import { useInfiniteQuery } from '@tanstack/react-query'
import { router, useIsFocused } from 'expo-router'
import { useState } from 'react'
import { Keyboard, View } from 'react-native'

import { queryClient } from '@/api/queries'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { MARGIN, createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { Header, HeaderAction } from '@/ui/Header'
import { SearchField } from '@/ui/Input'
import { showMenu } from '@/ui/menus'
import { usePullToRefresh } from '@/ui/rows'
import { Screen } from '@/ui/Screen'
import { SectionList } from '@/ui/scroll'
import { EmptyState, ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { Text } from '@/ui/Text'
import { LoadingPeople, PersonLine, PersonRow, PHOTO } from './people'
import { contactsQuery, MIN_TERM, type ContactListItem, type ContactOrder } from './queries'
import { sectionsOf } from './sections'

/** ContactsScreen lists everyone the office talks to. */
export function ContactsScreen() {
  const styles = useStyles()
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
  const retry = () => void query.refetch()

  return (
    <Screen
      background="background"
      header={
        <Header
          title={t('globals.terms.contact', 2)}
          leave="back"
          actions={
            <IconButton
              header
              icon="sort-outline-rounded"
              label={t('globals.messages.sortBy')}
              onPress={() => chooseOrder(order, setOrder)}
            />
          }
          main={
            canCreate ? (
              <HeaderAction
                icon="add-rounded"
                label={t('contact.new')}
                onPress={() => router.navigate(routes.newContact())}
              />
            ) : null
          }
        />
      }
    >
      <SectionList
        testID="contatos"
        sections={contacts ? sectionsOf(contacts, order.field) : []}
        keyExtractor={({ id }) => String(id)}
        renderItem={({ item }) => (
          // Results of the last search, while the new ones do not arrive.
          <View style={query.isPlaceholderData && styles.old}>
            <ContactRow contact={item} canOpen={canOpen} />
          </View>
        )}
        renderSectionHeader={({ section }) => (
          <Text
            weight="semibold"
            color="mutedForeground"
            accessibilityRole="header"
            style={styles.section}
          >
            {section.title}
          </Text>
        )}
        ItemSeparatorComponent={PersonLine}
        refreshControl={refreshControl}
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
              loading={query.isPlaceholderData}
              placeholder={t('app.contact.search')}
              accessibilityLabel={t('globals.messages.searchByNameEmailOrPhone')}
            />
            {typed > 0 && typed < MIN_TERM ? (
              <Text size="xs" color="mutedForeground" style={styles.hint}>
                {t('search.minQueryLength', { length: MIN_TERM })}
              </Text>
            ) : null}
            {contacts && query.isError && !query.isFetchNextPageError ? (
              <ErrorNote error={query.error} onRetry={retry} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          contacts ? (
            <EmptyState icon="person-search-outline-rounded" title={t('contact.noContactsFound')} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={retry} />
          ) : (
            <LoadingPeople />
          )
        }
        ListFooterComponent={<ListEnd query={query} />}
      />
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

function ContactRow({ contact, canOpen }: { contact: ContactListItem; canOpen: boolean }) {
  const name = fullName(contact)
  const open = () => {
    // Found by a search, the page would open under the keyboard.
    Keyboard.dismiss()
    router.navigate(routes.contact(contact.id))
  }
  return (
    <PersonRow
      photo={<Avatar name={name} uri={contact.avatar_url} size={PHOTO} />}
      name={name}
      end={
        !contact.enabled ? (
          <Text color="destructive">{t('globals.terms.blocked')}</Text>
        ) : contact.type === 'visitor' ? (
          <Text color="mutedForeground">{t('contact.type.visitor')}</Text>
        ) : null
      }
      onPress={canOpen ? open : undefined}
    >
      {contact.email ? (
        <Text color="mutedForeground" numberOfLines={1}>
          {contact.email}
        </Text>
      ) : null}
      {contact.external_user_id ? (
        <Text
          color="mutedForeground"
          numberOfLines={1}
          accessibilityLabel={`${t('globals.terms.contactExternalId')}: ${contact.external_user_id}`}
        >
          {contact.external_user_id}
        </Text>
      ) : null}
    </PersonRow>
  )
}

const useStyles = createStyles(() => ({
  list: { paddingBottom: space(6) },
  top: { gap: space(2), paddingHorizontal: MARGIN, paddingTop: space(1) },
  hint: { paddingHorizontal: space(3.5) },
  section: { paddingHorizontal: MARGIN, paddingTop: space(5), paddingBottom: space(1) },
  old: { opacity: 0.5 }
}))
