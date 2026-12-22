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
import { Text } from '@/ui/Text'
import { contactSearch, MIN_LENGTH } from '../busca/queries'

/**
 * useSuggestions finds contacts by what is being typed in the recipient's field, by name, e-mail or number. Who
 * may not read contacts gets none, and types it all.
 */
export function useSuggestions(typed: string, accepts: (contact: ContactSearchResult) => boolean) {
  const text = typed.trim()
  const term = useDebounced(text)
  const { data, isPlaceholderData } = useInfiniteQuery(contactSearch(term, useCan('contacts:read')))
  if (text.length < MIN_LENGTH || isPlaceholderData) return []
  return (data?.pages[0]?.results ?? []).filter(accepts)
}

/** ContactSuggestions takes the place of the rest of the form while the recipient is being chosen. */
export function ContactSuggestions({
  contacts,
  onChoose
}: {
  contacts: ContactSearchResult[]
  onChoose: (contact: ContactSearchResult) => void
}) {
  const styles = useStyles()
  return (
    <View
      style={styles.list}
      accessibilityRole="menu"
      accessibilityLabel={t('globals.terms.contact', 2)}
    >
      {contacts.map((contact) => (
        <Pressable
          key={contact.id}
          onPress={() => onChoose(contact)}
          accessibilityRole="menuitem"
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
              <Text size="xs" color="mutedForeground">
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
