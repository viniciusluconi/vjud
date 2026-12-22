import { useImperativeHandle, useRef, type ComponentRef, type ReactNode, type Ref } from 'react'
import { Pressable, TextInput, View, type TextInputProps } from 'react-native'

import type { Inbox } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { type } from '@/theme/typography'
import type { InputHandle } from '@/ui/Input'
import { pickOne } from '@/ui/menus'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'

// The web's lines of a new message: a short label, a field without a box and a line under them.

/** FormRow is one line of the form, with what is wrong with it under the field. */
export function FormRow({
  label,
  error,
  trailing,
  open,
  children
}: {
  label: string
  error?: string
  trailing?: ReactNode
  /** Goes on with the next line: there is no line between them. */
  open?: boolean
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View style={[styles.row, open && styles.open]}>
      <View style={styles.line}>
        <Text color="mutedForeground" style={styles.label}>
          {label}
        </Text>
        {children}
        {trailing}
      </View>
      {error ? (
        <Text
          size="13"
          weight="medium"
          color="destructive"
          style={styles.error}
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}
    </View>
  )
}

interface RowInputProps extends Omit<TextInputProps, 'style'> {
  ref?: Ref<InputHandle>
  /** What it is, for who does not see the label. */
  label: string
  disabled?: boolean
  /** The message itself, which grows with the text. */
  area?: boolean
}

export function RowInput({ ref, label, disabled, area, ...props }: RowInputProps) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    blur: () => field.current?.blur()
  }))
  return (
    <TextInput
      ref={field}
      accessibilityLabel={label}
      {...props}
      multiline={area}
      // The page scrolls, not the field.
      scrollEnabled={!area}
      editable={!disabled}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      keyboardAppearance={scheme}
      style={[styles.input, area && styles.area, disabled && styles.locked]}
    />
  )
}

/** RowSelect opens a list to choose from. */
export function RowSelect({
  label,
  value,
  placeholder,
  leading,
  onPress
}: {
  label: string
  value?: string
  placeholder: string
  leading?: ReactNode
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="combobox"
      accessibilityLabel={label}
      accessibilityValue={{ text: value ?? placeholder }}
      style={({ pressed }) => [styles.select, pressed && styles.pressed]}
    >
      {leading}
      <Text size="base" numberOfLines={1} style={[styles.value, !value && styles.placeholder]}>
        {value ?? placeholder}
      </Text>
      <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
    </Pressable>
  )
}

/** inboxOf is the inbox chosen before or, with only one to choose, that one. */
export const inboxOf = (inboxes: Inbox[], chosen: number | null) =>
  inboxes.find(({ id }) => id === chosen) ?? (inboxes.length === 1 ? inboxes[0] : undefined)

/** InboxRow chooses where the message leaves from. */
export function InboxRow({
  inboxes,
  inbox,
  error,
  onChange
}: {
  inboxes: Inbox[]
  inbox: Inbox | undefined
  error?: string
  onChange: (id: number) => void
}) {
  return (
    <FormRow label={t('globals.terms.from')} error={error}>
      <RowSelect
        label={t('globals.terms.inbox')}
        placeholder={t('placeholders.selectInbox')}
        value={inbox?.name}
        onPress={async () => {
          const chosen = await pickOne({
            title: t('placeholders.selectInbox'),
            options: inboxes.map(({ id, name }) => ({ value: id, label: name })),
            selected: inbox?.id
          })
          if (chosen) onChange(chosen)
        }}
      />
    </FormRow>
  )
}

const LABEL_WIDTH = 56

const useStyles = createStyles((colors) => ({
  row: { paddingHorizontal: space(4), borderBottomWidth: 1, borderBottomColor: colors.border },
  open: { borderBottomWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(2), minHeight: 44 },
  label: { minWidth: LABEL_WIDTH },
  error: { paddingLeft: LABEL_WIDTH + space(2), paddingBottom: space(2) },
  // Without a line height iOS centres the text of a one-line field by itself.
  input: {
    ...type('base'),
    lineHeight: undefined,
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    color: colors.foreground
  },
  area: {
    flex: undefined,
    lineHeight: 24,
    minHeight: space(40),
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    textAlignVertical: 'top'
  },
  locked: { color: colors.mutedForeground },
  select: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 44
  },
  pressed: { opacity: 0.6 },
  value: { flex: 1 },
  placeholder: { color: withAlpha(colors.mutedForeground, 0.6) }
}))
