import { useInfiniteQuery } from '@tanstack/react-query'
import { useIsFocused, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Keyboard, ScrollView, View } from 'react-native'

import type { WhatsAppContact } from '@/api/types/atendimento'
import { LoadingPeople, PersonLine, Slice } from '@/features/contatos/people'
import { t } from '@/i18n'
import { HOME_COUNTRY } from '@/lib/phone'
import { useDebounced } from '@/lib/useDebounced'
import { useCan } from '@/session/store'
import { groupByInitial, parseTypedNumber } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { NoteBox } from '@/ui/Card'
import { Chip } from '@/ui/controls'
import { SearchField } from '@/ui/Input'
import { Group, Row, SectionLabel, usePullToRefresh } from '@/ui/rows'
import { SectionList } from '@/ui/scroll'
import { ErrorNote, ErrorState, ListEnd } from '@/ui/states'
import { Text } from '@/ui/Text'
import { linkedBlock } from '../compositor/whatsapp'
import { ContactRow, NumberRow } from './ChatRows'
import { writeToNew } from './ContactSheet'
import { inboxFor, whatsAppContactsQuery, type LinkedInbox } from './linked'
import { chatWith, chatWithNumber, useOpening } from './newChat'

/** Who may not list everyone has to look for at least this much of a name or of a number. */
const MIN_LENGTH = 3

interface Props {
  /** The inboxes with a linked phone. There is at least one. */
  linked: LinkedInbox[]
  /** Over everything, such as the choice of the kind of message. */
  top: ReactNode
  /** Goes where one writes to who was chosen. */
  onGo: (route: Href) => void
  /** Begins with a template, which goes even when the phone does not send. */
  onTemplate: () => void
}

/** PeopleList is WhatsApp's "Nova conversa": the contacts by name, and any number that is typed. */
export function PeopleList({ linked, top, onGo, onTemplate }: Props) {
  const styles = useStyles()
  const mayRegister = useCan('contacts:write')
  const listsAll = useCan('contacts:read_all')
  const [chosen, setChosen] = useState(() => inboxFor(linked)?.id)
  const inbox = linked.find(({ id }) => id === chosen) ?? linked[0]!
  const blocked = linkedBlock(inbox.status)
  const { opening, open } = useOpening(onGo)

  const [text, setText] = useState('')
  const typed = text.trim()
  const term = useDebounced(typed)
  const query = useInfiniteQuery({
    ...whatsAppContactsQuery(term),
    subscribed: useIsFocused()
  })
  const refreshControl = usePullToRefresh(query.refetch)
  const { isError, error } = query
  const contacts = query.data && unique(query.data.pages.flatMap(({ results }) => results))
  const isEmpty = contacts?.length === 0
  /** What is on the screen is what was typed. */
  const settled = typed === term && !query.isPlaceholderData && !query.isPending
  const number =
    settled && isEmpty && !isError && mayRegister ? parseTypedNumber(typed, HOME_COUNTRY) : null

  const pick = (contact: WhatsAppContact) =>
    void open(contact.id, () => chatWith(contact, inbox.id))
  const pickNumber = () =>
    number && void open(number.number, () => chatWithNumber(number, inbox.id))
  const register = async () => {
    Keyboard.dismiss()
    const route = await writeToNew(inbox.id, number)
    if (route) onGo(route)
  }
  /** The keyboard's own button opens the first one, once the list is of what was typed. */
  const pickFirst = () => {
    if (!typed || !settled) return
    const first = contacts?.[0]
    if (first) pick(first)
    else pickNumber()
  }

  const sections = isEmpty
    ? []
    : typed
      ? [{ title: '', data: contacts ?? [] }]
      : groupByInitial(contacts ?? []).map(({ letter, items }) => ({ title: letter, data: items }))
  const retry = () => void query.refetch()

  return (
    <SectionList
      testID="pessoas"
      sections={sections}
      keyExtractor={({ id }) => String(id)}
      renderItem={({ item, index, section }) => (
        <Slice first={index === 0} last={index === section.data.length - 1}>
          <ContactRow
            contact={item}
            busy={opening === item.id}
            disabled={opening !== undefined}
            onPress={() => pick(item)}
          />
        </Slice>
      )}
      renderSectionHeader={({ section: { title } }) =>
        title ? (
          <Text
            weight="semibold"
            color="mutedForeground"
            accessibilityRole="header"
            style={styles.letter}
          >
            {title}
          </Text>
        ) : null
      }
      stickySectionHeadersEnabled={false}
      ItemSeparatorComponent={Line}
      refreshControl={refreshControl}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetching && !isError) void query.fetchNextPage()
      }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <>
          <View style={styles.top}>
            {top}
            {linked.length > 1 ? (
              <SendFrom linked={linked} chosen={inbox.id} onChoose={setChosen} />
            ) : null}
            <SearchField
              value={text}
              onChangeText={setText}
              loading={typed !== '' && !settled && !isError}
              placeholder={t('conversation.newChat.search')}
              // With nothing to choose from, there is only what is looked for.
              autoFocus={!listsAll}
              submitBehavior="submit"
              onSubmitEditing={pickFirst}
              style={styles.block}
            />
            {blocked.length ? (
              <NoteBox tone="warning" style={styles.block}>
                {blocked.map((line) => (
                  <Text key={line}>{line}</Text>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  label={t('globals.messages.sendTemplate')}
                  onPress={onTemplate}
                />
              </NoteBox>
            ) : null}
            {contacts && isError && !query.isFetchNextPageError ? (
              <View style={styles.block}>
                <ErrorNote error={error} onRetry={retry} />
              </View>
            ) : null}
          </View>
          {mayRegister && (!typed || number) ? (
            <Group style={styles.page}>
              <Row
                icon="person-add-outline-rounded"
                title={t('contact.new')}
                disabled={opening !== undefined}
                onPress={() => void register()}
              />
            </Group>
          ) : null}
          {contacts?.length ? <Heading>{t('conversation.newChat.contacts')}</Heading> : null}
        </>
      }
      ListEmptyComponent={
        !contacts ? (
          isError ? (
            <ErrorState error={error} onRetry={retry} />
          ) : (
            <Slice first last>
              <LoadingPeople />
            </Slice>
          )
        ) : number ? (
          <>
            <Heading>{t('conversation.newChat.notInContacts')}</Heading>
            <Slice first last>
              <NumberRow
                number={number.number}
                busy={opening === number.number}
                disabled={opening !== undefined}
                onPress={pickNumber}
              />
            </Slice>
          </>
        ) : settled && !isError ? (
          <Text color="mutedForeground" align="center" style={styles.quiet}>
            {!listsAll && typed.length < MIN_LENGTH
              ? t('conversation.newChat.searchHint')
              : typed
                ? t('globals.messages.noResultsFor', { query: typed })
                : t('contact.noContactsFound')}
          </Text>
        ) : undefined
      }
      ListFooterComponent={<ListEnd query={query} />}
    />
  )
}

/** The pages move while contacts are created, and one may come in two of them. */
const unique = (contacts: WhatsAppContact[]) => [
  ...new Map(contacts.map((contact) => [contact.id, contact])).values()
]

function Heading({ children }: { children: string }) {
  const styles = useStyles()
  return <SectionLabel style={styles.heading}>{children}</SectionLabel>
}

const Line = () => (
  <Slice>
    <PersonLine />
  </Slice>
)

/** SendFrom chooses the number the message leaves from. */
function SendFrom({
  linked,
  chosen,
  onChoose
}: {
  linked: LinkedInbox[]
  chosen: number
  onChoose: (id: number) => void
}) {
  const styles = useStyles()
  const label = t('conversation.newChat.sendFrom')
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollsToTop={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.inboxes}
    >
      <Text color="mutedForeground">{label}</Text>
      {linked.map(({ id, name }) => (
        <Chip
          key={id}
          label={name}
          accessibilityLabel={`${label} ${name}`}
          active={id === chosen}
          onPress={() => onChoose(id)}
        />
      ))}
    </ScrollView>
  )
}

const useStyles = createStyles(() => ({
  list: { flexGrow: 1, paddingBottom: space(6) },
  top: { gap: space(3), paddingTop: space(2), paddingBottom: space(2) },
  block: { marginHorizontal: space(4) },
  page: { paddingHorizontal: space(4), paddingTop: space(2) },
  inboxes: { alignItems: 'center', gap: space(2), paddingHorizontal: space(4) },
  // They begin where what is in the blocks does.
  heading: { paddingHorizontal: space(9), paddingTop: space(6) },
  letter: { paddingHorizontal: space(9), paddingTop: space(3), paddingBottom: space(2) },
  quiet: { paddingHorizontal: space(10), paddingTop: space(8) }
}))
