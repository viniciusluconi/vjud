import { useQuery } from '@tanstack/react-query'
import { useIsFocused, type Href } from 'expo-router'
import { View } from 'react-native'

import type { WhatsAppContact } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { HOME_COUNTRY } from '@/lib/phone'
import { useDebounced } from '@/lib/useDebounced'
import { useCan } from '@/session/store'
import { parseTypedNumber } from '@/shared/atendimento'
import { MARGIN, createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { PHOTO } from '../lista/RowLayout'
import { ContactRow, NumberRow } from '../nova/ChatRows'
import { contactsWithQuery, inboxFor, linkedInboxesQuery, type LinkedInbox } from '../nova/linked'
import { chatWith, chatWithNumber, useOpening, type TypedNumber } from '../nova/newChat'

// A whole phone number typed in the search can be written to from there, as in "Nova conversa": the contacts who have
// it, or the number itself when nobody here does.

interface Found {
  contacts: WhatsAppContact[]
  /** When it is nobody's. */
  number: TypedNumber | null
  linked: LinkedInbox[]
}

/** useTypedNumber finds whose number was typed, when a linked phone can write to it. */
export function useTypedNumber(typed: string, allowed: boolean) {
  const mayWrite = useCan('conversations:write')
  const mayRegister = useCan('contacts:write')
  const subscribed = useIsFocused()
  const number = allowed && mayWrite ? parseTypedNumber(typed, HOME_COUNTRY) : null
  // A space or a dash more is the same number, and is not looked for again.
  const term = useDebounced(number?.number)
  const linked = useQuery({ ...linkedInboxesQuery, enabled: number !== null, subscribed })
  const hasLinked = Boolean(linked.data?.length)
  const contacts = useQuery({
    ...contactsWithQuery(term ?? ''),
    enabled: hasLinked && term !== undefined,
    subscribed
  })
  const isSettled = number !== null && term === number.number
  const people = isSettled && hasLinked ? contacts.data : undefined
  // Without an answer there is nothing to offer, and the search itself goes on.
  const found: Found | null = people?.length
    ? { contacts: people, number: null, linked: linked.data! }
    : people && mayRegister
      ? { contacts: [], number, linked: linked.data! }
      : null
  return {
    found,
    isReading:
      number !== null && (!isSettled || linked.isPending || (hasLinked && contacts.isPending))
  }
}

/** TypedNumberRows shows them over what the search found. */
export function TypedNumberRows({
  found: { contacts, number, linked },
  onGo
}: {
  found: Found
  onGo: (route: Href) => void
}) {
  const styles = useStyles()
  const { opening, open } = useOpening(onGo)
  const inbox = inboxFor(linked)
  if (!inbox) return null
  const row = {
    photo: PHOTO,
    detail: linked.length > 1 ? `${t('conversation.newChat.sendFrom')} ${inbox.name}` : undefined,
    disabled: opening !== undefined
  }
  return (
    <View>
      <Text size="lg" weight="semibold" accessibilityRole="header" style={styles.title}>
        {t(number ? 'conversation.newChat.notInContacts' : 'conversation.newChat.contacts')}
      </Text>
      {contacts.map((contact) => (
        <ContactRow
          key={contact.id}
          {...row}
          says
          contact={contact}
          busy={opening === contact.id}
          onPress={() => void open(contact.id, () => chatWith(contact, inbox.id))}
        />
      ))}
      {number ? (
        <NumberRow
          {...row}
          number={number.number}
          busy={opening === number.number}
          onPress={() => void open(number.number, () => chatWithNumber(number, inbox.id))}
        />
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  title: { paddingHorizontal: MARGIN, paddingTop: space(4) }
}))
