import { getLocales } from 'expo-localization'
import type { ComponentRef, Ref } from 'react'
import { TextInput, type TextInputProps } from 'react-native'

import { createStyles, space, useTheme } from '@/theme'
import { type } from '@/theme/typography'
import { MAX_FONT_SCALE } from '@/ui/Text'

/**
 * typedDecimal keeps the comma as the decimal mark. On a phone set to another region the number keyboard only
 * has the point, and the server reads "10.500" as ten thousand and five hundred.
 */
export const typedDecimal = (before: string, after: string, mark: string | null | undefined) =>
  mark === '.' && after.length === before.length + 1 && !/[.,]/.test(before)
    ? after.replace('.', ',')
    : after

export interface DecimalProps extends Pick<TextInputProps, 'accessibilityLabel' | 'placeholder'> {
  ref?: Ref<ComponentRef<typeof TextInput>>
  value: string
  onChange: (value: string) => void
}

/**
 * DecimalInput is the field of a row for an amount or a percentage, which ends where the row does. What is typed goes
 * to the server as it is.
 */
export function DecimalInput({ value, onChange, ...props }: DecimalProps) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  return (
    <TextInput
      {...props}
      value={value}
      onChangeText={(text) =>
        onChange(typedDecimal(value, text, getLocales()[0]?.decimalSeparator))
      }
      keyboardType="decimal-pad"
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={colors.mutedForeground}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      keyboardAppearance={scheme}
      style={styles.input}
    />
  )
}

const useStyles = createStyles((colors) => ({
  // Without a line height iOS centres the text of a one-line field by itself.
  input: {
    ...type('base'),
    lineHeight: undefined,
    flexGrow: 1,
    flexBasis: space(24),
    minWidth: space(24),
    minHeight: 44,
    textAlign: 'right',
    color: colors.foreground
  }
}))
