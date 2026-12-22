import DateTimePicker from '@react-native-community/datetimepicker'
import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, useTheme } from '@/theme'
import { isoDayToBR } from '@web/viajud/dates'
import { Button, IconButton } from './Button'
import { present, type OverlayProps } from './overlay'
import { Sheet } from './Sheet'
import { Text } from './Text'

interface PickOptions {
  title: string
  value?: Date
  mode?: 'date' | 'datetime'
  minimum?: Date
  maximum?: Date
}

/** pickDate opens the iPhone's own calendar. Undefined when the person closes it. */
export const pickDate = (options: PickOptions) =>
  present<Date>((overlay) => <DateSheet {...overlay} {...options} />)

function DateSheet({
  visible,
  close,
  onClosed,
  title,
  value,
  mode = 'date',
  minimum,
  maximum
}: OverlayProps<Date> & PickOptions) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const [date, setDate] = useState(value ?? new Date())
  return (
    <Sheet visible={visible} onRequestClose={() => close()} onClosed={onClosed} title={title}>
      <View style={styles.picker}>
        <DateTimePicker
          value={date}
          mode={mode}
          display="inline"
          style={styles.calendar}
          locale="pt-BR"
          themeVariant={scheme}
          accentColor={colors.primary}
          minimumDate={minimum}
          maximumDate={maximum}
          onChange={(_, chosen) => chosen && setDate(chosen)}
        />
        <Button block label={t('app.action.choose')} onPress={() => close(date)} />
      </View>
    </Sheet>
  )
}

interface FieldProps {
  /** "2026-12-22", or empty. */
  value: string
  onChange: (value: string) => void
  title: string
  placeholder?: string
  clearable?: boolean
  invalid?: boolean
  disabled?: boolean
}

const pad = (number: number) => String(number).padStart(2, '0')
const toIsoDay = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

function fromIsoDay(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  // At noon, so no time zone moves it to another day.
  return year && month && day ? new Date(year, month - 1, day, 12) : undefined
}

/** DateField is a field for a day, filled from the iPhone's calendar. */
export function DateField({
  value,
  onChange,
  title,
  placeholder = t('app.date.placeholder'),
  clearable,
  invalid,
  disabled
}: FieldProps) {
  const styles = useStyles()
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={{ text: value ? isoDayToBR(value) : placeholder }}
      // VoiceOver takes the field as one thing and does not reach the button inside it.
      accessibilityActions={
        clearable && value ? [{ name: 'clear', label: t('app.date.clear') }] : undefined
      }
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'clear') onChange('')
      }}
      onPress={async () => {
        const chosen = await pickDate({ title, value: fromIsoDay(value) })
        if (chosen) onChange(toIsoDay(chosen))
      }}
      style={({ pressed }) => [
        styles.field,
        invalid && styles.invalid,
        pressed && styles.pressed,
        disabled && styles.disabled
      ]}
    >
      <Text
        size="base"
        tabular
        color={value ? 'foreground' : 'mutedForeground'}
        style={styles.text}
      >
        {value ? isoDayToBR(value) : placeholder}
      </Text>
      {clearable && value ? (
        <IconButton
          icon="close-rounded"
          label={t('app.date.clear')}
          size="icon-xs"
          color="mutedForeground"
          onPress={() => onChange('')}
        />
      ) : (
        <Icon name="calendar-today-outline-rounded" size={16} color="mutedForeground" />
      )}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  picker: { paddingHorizontal: space(4), gap: space(3) },
  // The iPhone draws it in a size of its own.
  calendar: { alignSelf: 'center' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 40,
    paddingLeft: space(3.5),
    paddingRight: space(3),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input
  },
  text: { flex: 1 },
  invalid: { borderColor: colors.destructive },
  pressed: { backgroundColor: colors.chatHover },
  disabled: { opacity: 0.5 }
}))
