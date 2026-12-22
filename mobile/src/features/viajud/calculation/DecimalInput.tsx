import { getLocales } from 'expo-localization'

import { Input, type InputProps } from '@/ui/Input'

/**
 * typedDecimal keeps the comma as the decimal mark. On a phone set to another region the number keyboard only
 * has the point, and the server reads "10.500" as ten thousand and five hundred.
 */
export const typedDecimal = (before: string, after: string, mark: string | null | undefined) =>
  mark === '.' && after.length === before.length + 1 && !/[.,]/.test(before)
    ? after.replace('.', ',')
    : after

interface Props extends Omit<InputProps, 'onChange' | 'onChangeText' | 'value'> {
  value: string
  onChange: (value: string) => void
}

/** DecimalInput is a field for an amount or a percentage. What is typed goes to the server as it is. */
export const DecimalInput = ({ value, onChange, ...props }: Props) => (
  <Input
    {...props}
    value={value}
    onChangeText={(text) => onChange(typedDecimal(value, text, getLocales()[0]?.decimalSeparator))}
    keyboardType="decimal-pad"
  />
)
