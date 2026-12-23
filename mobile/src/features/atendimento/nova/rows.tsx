import { useImperativeHandle, useRef, type ComponentRef, type ReactNode, type Ref } from 'react'
import { Pressable, TextInput, View, type TextInputProps } from 'react-native'

import type { Inbox } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { type } from '@/theme/typography'
import { useAnnounce } from '@/ui/announce'
import { Button, IconButton } from '@/ui/Button'
import type { InputHandle } from '@/ui/Input'
import { pickOne } from '@/ui/menus'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import type { Copies } from '../compositor/recipients'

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
  useAnnounce(error)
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
        <Text size="13" weight="medium" color="destructive" style={styles.error}>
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
}

export function RowInput({ ref, label, disabled, ...props }: RowInputProps) {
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
      editable={!disabled}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      keyboardAppearance={scheme}
      style={[styles.input, disabled && styles.locked]}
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
      accessibilityRole="button"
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

// ---------------------------------------------------------------- copies

const COPIES = [
  { name: 'cc', label: t('replyBox.cc'), remove: t('replyBox.removeCC') },
  { name: 'bcc', label: t('replyBox.bcc'), remove: t('replyBox.removeBCC') }
] as const

interface CopiesProps {
  copies: Copies
  onChange: (change: Partial<Copies>) => void
}

/** CopyButtons open the lines of the copies that are not there yet. */
export function CopyButtons({ copies, onChange }: CopiesProps) {
  const styles = useStyles()
  return COPIES.map(({ name, label }) =>
    copies[name] === null ? (
      <Button
        key={name}
        size="sm"
        variant="ghost"
        label={label}
        onPress={() => onChange({ [name]: '' })}
        style={styles.copy}
      />
    ) : null
  )
}

interface CopyRowsProps extends CopiesProps, Pick<TextInputProps, 'onFocus' | 'onBlur'> {
  errors: Partial<Record<keyof Copies, string>>
  fields?: Record<keyof Copies, Ref<InputHandle>>
}

/** CopyRows are the lines of who gets a copy, each with a button that takes it out. */
export function CopyRows({ copies, errors, fields, onChange, ...input }: CopyRowsProps) {
  return COPIES.map(({ name, label, remove }) => {
    const value = copies[name]
    if (value === null) return null
    return (
      <FormRow
        key={name}
        label={label}
        error={errors[name]}
        trailing={
          <IconButton
            size="icon-sm"
            icon="close-rounded"
            label={remove}
            color="mutedForeground"
            onPress={() => onChange({ [name]: null })}
          />
        }
      >
        <RowInput
          {...input}
          ref={fields?.[name]}
          // Only one that was just opened.
          autoFocus={value === ''}
          label={label}
          placeholder={t('replyBox.emailAddresess')}
          value={value}
          onChangeText={(text) => onChange({ [name]: text })}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </FormRow>
    )
  })
}

// ---------------------------------------------------------------- where it leaves from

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

/** SenderRow chooses the address an e-mail leaves from, when there is more than one. */
export function SenderRow({
  label,
  addresses,
  from,
  onChange
}: {
  /** Empty when the line above already says it. */
  label: string
  addresses: string[]
  from: string | undefined
  onChange: (change: { from: string }) => void
}) {
  if (addresses.length < 2) return null
  const title = t('globals.terms.fromEmailAddress')
  return (
    <FormRow label={label}>
      <RowSelect
        label={title}
        placeholder=""
        value={from}
        onPress={async () => {
          const chosen = await pickOne({
            title,
            options: addresses.map((address) => ({ value: address, label: address })),
            selected: from
          })
          if (chosen) onChange({ from: chosen })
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
  copy: { paddingHorizontal: space(2) },
  placeholder: { color: withAlpha(colors.mutedForeground, 0.6) }
}))
