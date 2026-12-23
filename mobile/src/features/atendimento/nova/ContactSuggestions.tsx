import { useInfiniteQuery } from '@tanstack/react-query'
import { Pressable, View } from 'react-native'

import type { ContactSearchResult } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { useDebounced } from '@/lib/useDebounced'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { contactSearch, MIN_LENGTH } from '../busca/queries'

interface Props {
  /** What is in the recipient's field, or nothing once a contact was chosen. */
  typed: string
  /** What a contact must have to get the message. */
  needs: 'email' | 'phone_number'
  onChoose: (contact: ContactSearchResult) => void
}

/**
 * ContactSuggestions finds contacts by what is being typed in the recipient's field: a name, an e-mail or a number.
 * Who may not read contacts gets none, and types it all.
 */
export function ContactSuggestions({ typed, needs, onChoose }: Props) {
  const styles = useStyles()
  const text = typed.trim()
  const { data, isPlaceholderData, error, refetch } = useInfiniteQuery(
    contactSearch(useDebounced(text), useCan('contacts:read'))
  )
  if (text.length < MIN_LENGTH || isPlaceholderData) return null
  if (error && !data) {
    return (
      <View style={styles.error}>
        <ErrorNote error={error} onRetry={() => void refetch()} />
      </View>
    )
  }
  const contacts = (data?.pages[0]?.results ?? []).filter((contact) => contact[needs])
  if (!contacts.length) return null
  return (
    <View style={styles.list} accessibilityLabel={t('globals.terms.contact', 2)}>
      {contacts.map((contact) => (
        <Pressable
          key={contact.id}
          onPress={() => onChoose(contact)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.contact, pressed && styles.pressed]}
        >
          <Text weight="medium">{fullName(contact)}</Text>
          {contact.phone_number ? (
            <Text size="xs" color="mutedForeground" tabular>
              {formatPhone(contact.phone_number, contact.phone_number_country_code)}
            </Text>
          ) : null}
          {contact.email ? (
            <Text size="xs" color="mutedForeground">
              {contact.email}
            </Text>
          ) : null}
          {contact.external_user_id ? (
            <View style={styles.external}>
              <Icon name="id-card-outline-rounded" size={12} color="mutedForeground" />
              <Text
                size="xs"
                color="mutedForeground"
                accessibilityLabel={`${t('globals.terms.contactExternalId')}: ${contact.external_user_id}`}
              >
                {contact.external_user_id}
              </Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  error: { margin: space(4) },
  list: { padding: space(2) },
  contact: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space(2),
    paddingVertical: space(2),
    borderRadius: 12,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  external: { flexDirection: 'row', alignItems: 'center', gap: space(1) }
}))
