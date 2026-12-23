import { useImperativeHandle, useRef, type ComponentRef, type ReactNode, type Ref } from 'react'
import { Pressable, TextInput, View, type TextInputProps } from 'react-native'

import type { Inbox } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { type } from '@/theme/typography'
import { useAnnounce } from '@/ui/announce'
import { Button, IconButton } from '@/ui/Button'
import { Separator } from '@/ui/Card'
import type { InputHandle } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import type { Copies } from '../compositor/recipients'

// The lines over a message, as the iPhone's Mail has them: a name, a field without a box beside it and a thin line
// under both.

/** FormRow is one line of the form, with what is wrong with it under the field. */
export function FormRow({
  label,
  error,
  trailing,
  last,
  children
}: {
  /** Empty when the line above already says it. */
  label: string
  error?: string
  trailing?: ReactNode
  /** Nothing comes after it: there is no line under it. */
  last?: boolean
  children: ReactNode
}) {
  const styles = useStyles()
  useAnnounce(error)
  return (
    <View>
      <View style={styles.line}>
        {label ? (
          <Text size="base" color="mutedForeground">
            {label}
          </Text>
        ) : null}
        {children}
        {trailing}
      </View>
      {error ? (
        <Text size="xs" weight="medium" color="destructive" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {last ? null : <Separator inset={space(4)} />}
    </View>
  )
}

interface RowInputProps extends Omit<TextInputProps, 'style'> {
  ref?: Ref<InputHandle>
  /** What it is, for who does not see the label. */
  label: string
}

export function RowInput({ ref, label, ...props }: RowInputProps) {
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
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={withAlpha(colors.mutedForeground, 0.6)}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      keyboardAppearance={scheme}
      style={styles.input}
    />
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

/** CopyLine opens the lines of the copies, as the iPhone's Mail does. */
export function CopyLine({ copies, onChange }: CopiesProps) {
  const styles = useStyles()
  if (copies.cc !== null || copies.bcc !== null) return null
  return (
    <FormRow label="">
      <Pressable
        onPress={() => onChange({ cc: '', bcc: '' })}
        accessibilityRole="button"
        style={({ pressed }) => [styles.copies, pressed && styles.pressed]}
      >
        <Text size="base" color="mutedForeground">
          {t('app.newConversation.copies')}
        </Text>
      </Pressable>
    </FormRow>
  )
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
          // Only one that was just opened: the first, when it was both.
          autoFocus={value === '' && (name === 'cc' || copies.cc !== '')}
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

/** InboxRow says where the message leaves from, and chooses it when there is more than one inbox. */
export function InboxRow({
  inboxes,
  inbox,
  error,
  last,
  onChange
}: {
  inboxes: Inbox[]
  inbox: Inbox | undefined
  error?: string
  last?: boolean
  onChange: (id: number) => void
}) {
  const styles = useStyles()
  return (
    <FormRow label={t('globals.terms.from')} error={error} last={last}>
      {inboxes.length > 1 ? (
        <Select
          title={t('globals.terms.inbox')}
          placeholder={t('placeholders.selectInbox')}
          value={inbox?.id}
          options={inboxes.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={onChange}
          style={styles.select}
        />
      ) : (
        <Text size="base" numberOfLines={1} style={styles.value}>
          {inbox?.name}
        </Text>
      )}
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
  const styles = useStyles()
  if (addresses.length < 2) return null
  return (
    <FormRow label={label}>
      <Select
        title={t('globals.terms.fromEmailAddress')}
        value={from}
        options={addresses.map((address) => ({ value: address, label: address }))}
        onChange={(address) => onChange({ from: address })}
        style={styles.select}
      />
    </FormRow>
  )
}

const LINE = 48

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: LINE,
    paddingHorizontal: space(4)
  },
  error: { paddingHorizontal: space(4), paddingBottom: space(2) },
  // Without a line height iOS centres the text of a one-line field by itself.
  input: {
    ...type('base'),
    lineHeight: undefined,
    flex: 1,
    minWidth: 0,
    minHeight: LINE,
    color: colors.foreground
  },
  // It is the line that has the box.
  select: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent'
  },
  value: { flex: 1 },
  copy: { paddingHorizontal: space(1.5) },
  copies: { flex: 1, minHeight: LINE, justifyContent: 'center' },
  pressed: { opacity: 0.6 }
}))
