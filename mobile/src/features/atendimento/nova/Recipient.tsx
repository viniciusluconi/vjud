import { useQuery } from '@tanstack/react-query'
import type { Ref } from 'react'
import { Pressable, View } from 'react-native'

import { contactQuery } from '@/features/contatos/queries'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import type { InputHandle } from '@/ui/Input'
import { Text } from '@/ui/Text'
import type { Contact } from './draft'
import { FormRow, RowInput } from './rows'

/** Recipient is who gets the message. Touching it goes back to the search. */
export function Recipient({
  label,
  contact,
  address,
  disabled,
  onPress
}: {
  /** What it is, for who does not see the label. */
  label: string
  contact: Contact | null
  address: string
  disabled: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  // Read for the photo, which the search does not bring.
  const { data: known } = useQuery(contactQuery(contact?.id ?? 0))
  const name = fullName(contact)
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      accessibilityValue={{ text: [name, address].filter(Boolean).join(', ') }}
      accessibilityHint={t('app.newConversation.changeRecipient')}
      style={({ pressed }) => [styles.recipient, pressed && styles.pressed]}
    >
      {contact ? <Avatar name={name} uri={known?.avatar_url} size={36} /> : null}
      <View style={styles.names}>
        <Text size="base" numberOfLines={1}>
          {name || address}
        </Text>
        {name ? (
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {address}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

/** NameRow is the name of somebody who is not a contact yet. */
export function NameRow({
  ref,
  firstName,
  lastName,
  error,
  last,
  autoFocus,
  onChange
}: {
  ref?: Ref<InputHandle>
  firstName: string
  lastName: string
  error?: string
  last?: boolean
  autoFocus?: boolean
  onChange: (change: { firstName: string } | { lastName: string }) => void
}) {
  return (
    <FormRow label={t('globals.terms.name')} error={error} last={last}>
      <RowInput
        ref={ref}
        label={t('globals.terms.firstName')}
        placeholder={t('globals.terms.firstName')}
        value={firstName}
        autoFocus={autoFocus}
        autoCapitalize="words"
        onChangeText={(text) => onChange({ firstName: text })}
      />
      <RowInput
        label={t('globals.terms.lastName')}
        placeholder={t('globals.terms.lastName')}
        value={lastName}
        autoCapitalize="words"
        onChangeText={(text) => onChange({ lastName: text })}
      />
    </FormRow>
  )
}

const useStyles = createStyles(() => ({
  recipient: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    minHeight: 44,
    paddingVertical: space(2)
  },
  pressed: { opacity: 0.6 },
  names: { flex: 1, minWidth: 0 }
}))
