import type { RefObject } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { countries, countryOf, flagOf } from '@/lib/phone'
import { createStyles, space } from '@/theme'
import type { InputHandle } from '@/ui/Input'
import { pickOne, type Option } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { FieldRow, RowInput } from './FieldRow'

const flag = (iso: string) => <Text size="lg">{flagOf(iso)}</Text>

export const countryOptions: Option<string>[] = countries.map(({ iso, name }) => ({
  value: iso,
  label: name,
  leading: flag(iso)
}))

/** chooseCountry lists the countries by name, with their calling codes. Undefined when the person closes the list. */
export const chooseCountry = (selected: string) =>
  pickOne({ title: t('globals.terms.country'), options: callingOptions, selected })

const callingOptions: Option<string>[] = countries.map(({ iso, name, code }) => ({
  value: iso,
  label: `${name} (${code})`,
  leading: flag(iso)
}))

interface Props {
  /** The country's ISO code, or empty. */
  country: string
  onCountry: (iso: string) => void
  number: string
  onNumber: (number: string) => void
  error?: string
  field: RefObject<InputHandle | null>
}

/** PhoneField is a phone number with its country: the calling code at the left, and the number after it. */
export function PhoneField({ country, onCountry, number, onNumber, error, field }: Props) {
  const styles = useStyles()
  const chosen = countryOf(country)
  const label = t('globals.terms.phoneNumber')
  const choose = async () => {
    const iso = await chooseCountry(country)
    if (iso) onCountry(iso)
  }
  return (
    <FieldRow label={label} error={error} field={field}>
      <View style={styles.line}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('globals.terms.countryCode')}
          accessibilityValue={{ text: chosen ? `${chosen.name} ${chosen.code}` : undefined }}
          onPress={() => void choose()}
          hitSlop={{ top: 12, bottom: 4, left: 12 }}
          style={({ pressed }) => [styles.country, pressed && styles.pressed]}
        >
          {chosen ? (
            <>
              {flag(chosen.iso)}
              <Text size="base" color="mutedForeground" tabular>
                {chosen.code}
              </Text>
            </>
          ) : (
            <Text size="base" color="mutedForeground">
              {t('globals.terms.select')}
            </Text>
          )}
          <Icon name="unfold-more-rounded" size={14} color="mutedForeground" />
        </Pressable>
        <RowInput
          ref={field}
          value={number}
          onChangeText={onNumber}
          keyboardType="phone-pad"
          textContentType="none"
          autoComplete="off"
          accessibilityLabel={label}
          style={styles.number}
        />
      </View>
    </FieldRow>
  )
}

const useStyles = createStyles((colors) => ({
  line: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: -7 },
  country: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    paddingRight: space(3),
    borderRightWidth: 0.5,
    borderRightColor: colors.border
  },
  pressed: { opacity: 0.6 },
  number: { flex: 1, marginTop: 0 }
}))
