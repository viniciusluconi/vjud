import type { Ref } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { countries, countryOf, flagOf } from '@/lib/phone'
import { createStyles, space } from '@/theme'
import { Field, Input, type InputHandle } from '@/ui/Input'
import { pickOne, type Option } from '@/ui/menus'
import { Text } from '@/ui/Text'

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
  ref?: Ref<InputHandle>
}

/** PhoneField is a phone number with its country: the calling code at the left, joined to the number. */
export function PhoneField({ country, onCountry, number, onNumber, error, ref }: Props) {
  const styles = useStyles()
  const chosen = countryOf(country)
  const choose = async () => {
    const iso = await chooseCountry(country)
    if (iso) onCountry(iso)
  }
  return (
    <Field muted label={t('globals.terms.phoneNumber')} error={error}>
      <View style={styles.line}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('globals.terms.country')}
          accessibilityValue={{ text: chosen ? `${chosen.name} ${chosen.code}` : undefined }}
          onPress={() => void choose()}
          style={({ pressed }) => [styles.country, pressed && styles.pressed]}
        >
          {chosen ? (
            <>
              {flag(chosen.iso)}
              <Text size="xs" color="mutedForeground" tabular>
                ({chosen.code})
              </Text>
            </>
          ) : (
            <Text color="mutedForeground">{t('globals.terms.select')}</Text>
          )}
          <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
        </Pressable>
        <Input
          ref={ref}
          value={number}
          onChangeText={onNumber}
          invalid={Boolean(error)}
          keyboardType="phone-pad"
          textContentType="none"
          autoComplete="off"
          style={styles.number}
        />
      </View>
    </Field>
  )
}

const useStyles = createStyles((colors) => ({
  line: { flexDirection: 'row' },
  country: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 40,
    paddingLeft: space(3.5),
    paddingRight: space(2.5),
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderRightWidth: 0,
    borderColor: colors.input
  },
  pressed: { backgroundColor: colors.chatHover },
  number: { flex: 1, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }
}))
