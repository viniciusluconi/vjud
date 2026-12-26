import { useInfiniteQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Pressable, View, type TextInputProps } from 'react-native'

import type { ContactSearchResult } from '@/api/types/atendimento'
import { knownContact } from '@/features/contatos/queries'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { formatPhone } from '@/lib/phone'
import { digitsOf, fullName, isEmail } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { useCan } from '@/session/store'
import { createStyles, greyFill, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { Card } from '@/ui/Card'
import { SearchField } from '@/ui/Input'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { contactSearch, MIN_LENGTH } from '../busca/queries'
import type { Contact, NewChannel } from './draft'

interface Kind {
  /** What a contact must have to get the message. */
  needs: 'email' | 'phone_number'
  /** The field, for who does not see the screen. */
  label: string
  placeholder: string
  hint: string
  keyboard: TextInputProps['keyboardType']
  /** Whether what was typed is enough to write to somebody who is not a contact yet. */
  isAddress: (typed: string) => boolean
  isSame: (known: string, typed: string) => boolean
}

const KINDS: Record<NewChannel, Kind> = {
  email: {
    needs: 'email',
    label: t('globals.terms.to'),
    placeholder: t('app.newConversation.searchEmail'),
    hint: t('app.newConversation.newEmailHint'),
    keyboard: 'email-address',
    isAddress: isEmail,
    isSame: (known, typed) => known.toLowerCase() === typed.toLowerCase()
  },
  whatsapp: {
    needs: 'phone_number',
    label: t('globals.terms.phoneNumber'),
    placeholder: t('conversation.forward.search'),
    hint: t('app.newConversation.newNumberHint'),
    // Digits first, and letters to look for a contact by name.
    keyboard: 'numbers-and-punctuation',
    isAddress: (typed) => /^\+?[\d\s().-]+$/.test(typed) && digitsOf(typed).length >= MIN_LENGTH,
    isSame: (known, typed) => digitsOf(known) === digitsOf(typed)
  }
}

interface Props {
  channel: NewChannel
  /** What was typed before, to go on from it. */
  initial: string
  onContact: (contact: Contact) => void
  /** Somebody who is not a contact yet, by their address or number. */
  onNew: (address: string) => void
  /** Goes back to who was chosen before. */
  onCancel?: () => void
}

/**
 * RecipientSearch finds who gets the message, by a name, an e-mail or a number. What was typed also serves to write to
 * somebody new.
 */
export function RecipientSearch({ channel, initial, onContact, onNew, onCancel }: Props) {
  const styles = useStyles()
  const { needs, label, placeholder, hint, keyboard, isAddress, isSame } = KINDS[channel]
  const mayRegister = useCan('contacts:write') || channel === 'email'
  const [written, setWritten] = useState(initial)
  const typed = written.trim()
  const term = useDebounced(typed)
  const { data, isFetching, error, refetch } = useInfiniteQuery(contactSearch(term, true))

  const searches = typed.length >= MIN_LENGTH
  const settled = term === typed && !isFetching
  const contacts = searches
    ? (data?.pages[0]?.results ?? []).filter((contact) => contact[needs])
    : []
  // Only once the search ends: it may be a contact's.
  const isNew =
    mayRegister &&
    settled &&
    isAddress(typed) &&
    !contacts.some((contact) => isSame(contact[needs]!, typed))

  const quiet = !searches
    ? mayRegister
      ? hint
      : t('app.newConversation.onlyContacts')
    : settled && t('globals.messages.noResultsFor', { query: typed })

  return (
    <>
      <View style={styles.field}>
        <SearchField
          autoFocus
          value={written}
          onChangeText={setWritten}
          loading={searches && !settled}
          accessibilityLabel={label}
          placeholder={placeholder}
          keyboardType={keyboard}
          returnKeyType={isNew ? 'next' : 'search'}
          submitBehavior="submit"
          onSubmitEditing={() => isNew && onNew(typed)}
          style={styles.search}
        />
        {onCancel ? (
          <IconButton
            header
            variant="secondary"
            icon="close-rounded"
            label={t('globals.messages.cancel')}
            onPress={onCancel}
          />
        ) : null}
      </View>
      {searches && error && !data ? (
        <View style={styles.block}>
          <ErrorNote error={error} onRetry={() => void refetch()} />
        </View>
      ) : null}
      {contacts.length || isNew ? (
        <Card flush style={styles.block}>
          {contacts.map((contact, index) => (
            <ContactRow
              key={contact.id}
              contact={contact}
              needs={needs}
              first={index === 0}
              onPress={() => onContact(contact)}
            />
          ))}
          {isNew ? (
            <PersonRow
              leading={
                <View style={styles.circle}>
                  <Icon name="person-add-outline-rounded" size={22} color="primary" />
                </View>
              }
              name={typed}
              detail={t('contact.new')}
              first={!contacts.length}
              onPress={() => onNew(typed)}
            />
          ) : null}
        </Card>
      ) : error ? null : (
        <Text color="mutedForeground" align="center" style={styles.quiet}>
          {quiet}
        </Text>
      )}
    </>
  )
}

function ContactRow({
  contact,
  needs,
  ...row
}: {
  contact: ContactSearchResult
  needs: Kind['needs']
  first: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  const phone = formatPhone(contact.phone_number, contact.phone_number_country_code)
  const addresses = needs === 'email' ? [contact.email, phone] : [phone, contact.email]
  const name = fullName(contact)
  const id = contact.external_user_id
  return (
    <PersonRow
      {...row}
      leading={
        <Avatar
          name={name}
          // The search does not bring the photo. The list of contacts, once it was open, has it.
          uri={knownContact(contact.id)?.avatar_url}
          size={PHOTO}
        />
      }
      name={name || addresses[0]!}
      detail={addresses.filter(Boolean).join(' · ')}
    >
      {id ? (
        <View style={styles.external}>
          <Icon name="id-card-outline-rounded" size={14} color="mutedForeground" />
          <Text
            size="xs"
            color="mutedForeground"
            numberOfLines={1}
            accessibilityLabel={`${t('globals.terms.contactExternalId')}: ${id}`}
          >
            {id}
          </Text>
        </View>
      ) : null}
    </PersonRow>
  )
}

function PersonRow({
  leading,
  name,
  detail,
  first,
  children,
  onPress
}: {
  leading: ReactNode
  name: string
  detail: string
  first: boolean
  children?: ReactNode
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <>
      {first ? null : <View style={styles.line} />}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [styles.person, pressed && styles.pressed]}
      >
        {leading}
        <View style={styles.names}>
          <Text size="base" numberOfLines={1}>
            {name}
          </Text>
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {detail}
          </Text>
          {children}
        </View>
      </Pressable>
    </>
  )
}

const PHOTO = 40

const useStyles = createStyles((colors) => ({
  field: { flexDirection: 'row', alignItems: 'center', gap: space(2), marginHorizontal: space(4) },
  search: { flex: 1 },
  block: { marginHorizontal: space(4) },
  quiet: { paddingHorizontal: space(10) },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 60,
    paddingHorizontal: space(4),
    paddingVertical: space(2)
  },
  pressed: { backgroundColor: greyFill(colors) },
  // It begins at the names.
  line: {
    height: 0.5,
    marginLeft: space(4) + PHOTO + space(3),
    marginRight: space(4),
    backgroundColor: colors.border
  },
  names: { flex: 1, minWidth: 0 },
  external: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  circle: {
    width: PHOTO,
    height: PHOTO,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: PHOTO / 2,
    backgroundColor: greyFill(colors)
  }
}))
