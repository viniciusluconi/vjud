import { useRef, type ComponentProps, type ComponentRef, type ReactNode } from 'react'
import { Pressable, View, type TextInput } from 'react-native'

import { FieldRow, RowInput } from '@/features/contatos/FieldRow'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, greyFill, space } from '@/theme'
import { touched } from '@/ui/anchor'
import { IconButton } from '@/ui/Button'
import { CheckLine } from '@/ui/controls'
import type { InputHandle, InputProps } from '@/ui/Input'
import { choose, type Option } from '@/ui/menus'
import { SectionLabel } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { DecimalInput, type DecimalProps } from './DecimalInput'

/** Part is a section made of more than one block. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View>
      <SectionLabel>{title}</SectionLabel>
      <View style={styles.blocks}>{children}</View>
    </View>
  )
}

// The rows of the form, for a `Group`: what each thing is called and, at the end of the row, what is in it.

/** TextRow is for words, which take the whole row under their name. */
export function TextRow({ label, ...input }: Omit<InputProps, 'ref'> & { label: string }) {
  const field = useRef<InputHandle>(null)
  return (
    <FieldRow label={label} field={field}>
      <RowInput {...input} ref={field} accessibilityLabel={label} />
    </FieldRow>
  )
}

/** DecimalRow is for an amount or a percentage. */
export function DecimalRow({
  label,
  ...input
}: Pick<DecimalProps, 'value' | 'onChange' | 'placeholder'> & { label: string }) {
  const styles = useStyles()
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  return (
    <Pressable
      accessible={false}
      onPress={() => field.current?.focus()}
      style={[styles.row, styles.field]}
    >
      <Text size="base" style={[styles.name, styles.beside]}>
        {label}
      </Text>
      <DecimalInput {...input} ref={field} accessibilityLabel={label} />
    </Pressable>
  )
}

/** ChoiceRow is for one of a few options. A chosen one that does not fit beside the name goes under it, whole. */
export function ChoiceRow({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: Option<string>[]
  onChange: (value: string) => void
}) {
  const styles = useStyles()
  const current = options.find((option) => option.value === value)?.label
  return (
    <Pressable
      onPress={async (event) => {
        touched(event)
        const chosen = await choose({ title: label, options, selected: value })
        if (chosen !== undefined) onChange(chosen)
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: current }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.sides, styles.wrap]}>
        <Text size="base" style={styles.wide}>
          {label}
        </Text>
        <Text size="base" color="mutedForeground" style={styles.name}>
          {current}
        </Text>
      </View>
      <Icon name="unfold-more-rounded" size={14} color="mutedForeground" />
    </Pressable>
  )
}

/** CheckRow is something that is taken into account or not. */
export function CheckRow(props: Omit<ComponentProps<typeof CheckLine>, 'children'>) {
  const styles = useStyles()
  return (
    <View style={styles.check}>
      <CheckLine {...props}>
        <Text size="base">{props.label}</Text>
      </CheckLine>
    </View>
  )
}

/** NameRow is the first of a block that the person added, with the button that takes the block out. */
export function NameRow({
  name,
  removeLabel,
  onRemove
}: {
  name: string
  removeLabel: string
  onRemove: () => void
}) {
  const styles = useStyles()
  return (
    <View style={styles.row}>
      <Text size="base" weight="semibold" style={styles.wide}>
        {name}
      </Text>
      <IconButton
        size="icon-xs"
        variant="secondary"
        icon="close-rounded"
        label={removeLabel}
        onPress={onRemove}
      />
    </View>
  )
}

/** ActionRow does something at once, such as bringing one more block. */
export function ActionRow({
  icon,
  label,
  loading,
  onPress
}: {
  icon: IconName
  label: string
  loading?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(loading), busy: Boolean(loading) }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {loading ? (
        <Spinner size={22} color="primary" />
      ) : (
        <Icon name={icon} size={22} color="primary" />
      )}
      <Text size="base" color="primaryText" style={styles.name}>
        {label}
      </Text>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  blocks: { gap: space(3) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 52,
    paddingHorizontal: space(5),
    paddingVertical: space(2)
  },
  name: { flexShrink: 1 },
  wide: { flexGrow: 1, flexShrink: 1 },
  // A row with a field in it, which is almost as tall as the row.
  field: { paddingVertical: space(1) },
  beside: { paddingVertical: space(1) },
  wrap: { flexWrap: 'wrap', rowGap: 0 },
  sides: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', columnGap: space(3) },
  check: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: space(5),
    paddingVertical: space(1)
  },
  pressed: { backgroundColor: greyFill(colors) }
}))
