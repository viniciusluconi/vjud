import { useState, type ReactNode } from 'react'
import { FlatList, Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { foldText } from '@web/viajud/text'
import { createStyles, radius, space, type ColorName } from '@/theme'
import { Button, type ButtonVariant } from './Button'
import { Dialog } from './Dialog'
import { Field, Input, SearchField } from './Input'
import { present, type OverlayProps } from './overlay'
import { Sheet } from './Sheet'
import { Text } from './Text'

// ---------------------------------------------------------------- menu

export interface MenuItem {
  label: string
  icon?: IconName
  /** In the place of the icon, for a drawing that is not a Material Symbol. */
  leading?: ReactNode
  /** Under the label, in small text. */
  hint?: string
  destructive?: boolean
  disabled?: boolean
  checked?: boolean
  onPress: () => void
}

interface MenuOptions {
  title?: string
  description?: string
  /** Groups are split by a line. Falsy entries are left out. */
  items: (MenuItem | false | null | undefined | 'separator')[]
}

/** showMenu opens the web's dropdown as a sheet, and runs the chosen entry once it has closed. */
export async function showMenu(options: MenuOptions) {
  haptics.light()
  const chosen = await present<MenuItem>((overlay) => <MenuSheet {...overlay} {...options} />)
  chosen?.onPress()
}

function MenuSheet({
  visible,
  close,
  onClosed,
  title,
  description,
  items
}: OverlayProps<MenuItem> & MenuOptions) {
  const styles = useStyles()
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={title}
      description={description}
    >
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.menu}>
        {items.map((item, index) =>
          !item ? null : item === 'separator' ? (
            <View key={index} style={styles.separator} />
          ) : (
            <MenuRow key={index} {...item} onPress={() => close(item)} />
          )
        )}
      </ScrollView>
    </Sheet>
  )
}

/** MenuRow is one line of a menu or of a list of choices. */
export function MenuRow({
  label,
  icon,
  leading,
  hint,
  destructive,
  disabled,
  checked,
  multiple,
  onPress
}: Omit<MenuItem, 'onPress'> & { multiple?: boolean; onPress: () => void }) {
  const styles = useStyles()
  const color: ColorName = destructive ? 'destructive' : 'popoverForeground'
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={multiple ? 'checkbox' : 'button'}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{
        disabled,
        checked: multiple ? Boolean(checked) : undefined,
        selected: checked
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {leading}
      {icon ? (
        <Icon name={icon} size={20} color={destructive ? 'destructive' : 'mutedForeground'} />
      ) : null}
      <View style={styles.rowText}>
        <Text size="base" color={color}>
          {label}
        </Text>
        {hint ? (
          <Text size="xs" color="mutedForeground">
            {hint}
          </Text>
        ) : null}
      </View>
      {checked ? <Icon name="check-rounded" size={20} color="primary" /> : null}
    </Pressable>
  )
}

// ---------------------------------------------------------------- confirmation

interface ConfirmOptions {
  title: string
  description?: string
  /** The button that goes ahead. */
  action: string
  cancel?: string
  variant?: ButtonVariant
  /** Asks for a text, given back in `text`. The action waits for it. */
  field?: {
    label: string
    placeholder?: string
    initial?: string
    /** Why the last text was refused, when it is asked for again. */
    error?: string
    /** The text is a number. */
    numeric?: boolean
  }
}

/** confirm asks before doing something. False when the person gives up. */
export async function confirm(options: ConfirmOptions): Promise<boolean> {
  return (
    (await present<string>((overlay) => <ConfirmBox {...overlay} {...options} />)) !== undefined
  )
}

/** confirmWithText is confirm with a field. Undefined when the person gives up. */
export const confirmWithText = (
  options: ConfirmOptions & Required<Pick<ConfirmOptions, 'field'>>
) => present<string>((overlay) => <ConfirmBox {...overlay} {...options} />)

function ConfirmBox({
  visible,
  close,
  onClosed,
  title,
  description,
  action,
  cancel = t('globals.messages.cancel'),
  variant = 'default',
  field
}: OverlayProps<string> & ConfirmOptions) {
  const [text, setText] = useState(field?.initial ?? '')
  const ready = !field || text.trim() !== ''
  return (
    <Dialog
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={title}
      description={description}
      footer={
        <>
          <Button
            block
            label={action}
            variant={variant}
            disabled={!ready}
            onPress={() => close(text.trim())}
          />
          <Button block label={cancel} variant="outline" onPress={() => close()} />
        </>
      }
    >
      {field ? (
        <Field label={field.label} error={text === field.initial ? field.error : undefined}>
          <Input
            value={text}
            onChangeText={setText}
            placeholder={field.placeholder}
            keyboardType={field.numeric ? 'number-pad' : 'default'}
            autoFocus
          />
        </Field>
      ) : null}
    </Dialog>
  )
}

// ---------------------------------------------------------------- choosing from a list

export interface Option<T> {
  value: T
  label: string
  hint?: string
  icon?: IconName
  leading?: ReactNode
  disabled?: boolean
}

interface PickOptions<T> {
  title: string
  description?: string
  options: Option<T>[]
  /** Shows a field to filter the options. On by itself in long lists. */
  search?: boolean
  empty?: string
}

const SEARCH_FROM = 12

/** pickOne opens a list to choose one option. Undefined when the person closes it. */
export const pickOne = <T,>(options: PickOptions<T> & { selected?: T }) =>
  present<{ value: T }>((overlay) => <OneSheet {...overlay} {...options} />).then(
    (answer) => answer?.value
  )

/** pickMany opens a list to mark several options. Undefined when the person closes it without saving. */
export const pickMany = <T,>(options: PickOptions<T> & { selected: T[] }) =>
  present<T[]>((overlay) => <ManySheet {...overlay} {...options} />)

function useFilter<T>({ options, search = options.length >= SEARCH_FROM }: PickOptions<T>) {
  const [text, setText] = useState('')
  const term = foldText(text.trim())
  const shown = term ? options.filter((option) => foldText(option.label).includes(term)) : options
  return { search, text, setText, shown }
}

function OneSheet<T>({
  visible,
  close,
  onClosed,
  ...props
}: OverlayProps<{ value: T }> & PickOptions<T> & { selected?: T }) {
  const filter = useFilter(props)
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={props.title}
      description={props.description}
      tall={filter.search}
    >
      <OptionList
        {...filter}
        empty={props.empty}
        isChecked={(value) => value === props.selected}
        onPress={(value) => {
          haptics.selection()
          close({ value })
        }}
      />
    </Sheet>
  )
}

function ManySheet<T>({
  visible,
  close,
  onClosed,
  ...props
}: OverlayProps<T[]> & PickOptions<T> & { selected: T[] }) {
  const styles = useStyles()
  const filter = useFilter(props)
  const [marked, setMarked] = useState(props.selected)
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={props.title}
      description={props.description}
      tall={filter.search}
    >
      <OptionList
        {...filter}
        multiple
        empty={props.empty}
        isChecked={(value) => marked.includes(value)}
        onPress={(value) => {
          haptics.selection()
          setMarked(
            marked.includes(value) ? marked.filter((item) => item !== value) : [...marked, value]
          )
        }}
      />
      <View style={styles.footer}>
        <Button block label={t('globals.messages.save')} onPress={() => close(marked)} />
      </View>
    </Sheet>
  )
}

function OptionList<T>({
  search,
  text,
  setText,
  shown,
  empty = t('globals.messages.noResultsFound'),
  multiple,
  isChecked,
  onPress
}: ReturnType<typeof useFilter<T>> & {
  empty?: string
  multiple?: boolean
  isChecked: (value: T) => boolean
  onPress: (value: T) => void
}) {
  const styles = useStyles()
  return (
    <>
      {search ? (
        <SearchField
          value={text}
          onChangeText={setText}
          placeholder={t('globals.terms.search')}
          style={styles.search}
        />
      ) : null}
      <FlatList
        data={shown}
        keyExtractor={(_, index) => String(index)}
        style={styles.list}
        contentContainerStyle={styles.menu}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        alwaysBounceVertical={false}
        ListEmptyComponent={
          <Text color="mutedForeground" align="center" style={styles.empty}>
            {empty}
          </Text>
        }
        renderItem={({ item }) => (
          <MenuRow
            label={item.label}
            hint={item.hint}
            icon={item.icon}
            leading={item.leading}
            disabled={item.disabled}
            multiple={multiple}
            checked={isChecked(item.value)}
            onPress={() => onPress(item.value)}
          />
        )}
      />
    </>
  )
}

// ---------------------------------------------------------------- select

interface SelectProps<T> {
  value: T | null | undefined
  options: Option<T>[]
  onChange: (value: T) => void
  /** Names the list when it opens. */
  title: string
  placeholder?: string
  disabled?: boolean
  invalid?: boolean
  /** Shows the whole value, in as many lines as it takes, as the web's combobox does. */
  wrap?: boolean
  style?: StyleProp<ViewStyle>
}

/** Select looks like a field and opens a list to choose from. */
export function Select<T>({
  value,
  options,
  onChange,
  title,
  placeholder,
  disabled,
  invalid,
  wrap,
  style
}: SelectProps<T>) {
  const styles = useStyles()
  const current = options.find((option) => option.value === value)
  return (
    <Pressable
      disabled={disabled}
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={{ text: current?.label ?? placeholder }}
      accessibilityState={{ disabled }}
      onPress={async () => {
        const chosen = await pickOne({ title, options, selected: current?.value })
        if (chosen !== undefined) onChange(chosen)
      }}
      style={({ pressed }) => [
        styles.select,
        wrap && styles.wrap,
        style,
        invalid && styles.invalid,
        pressed && styles.pressedField,
        disabled && styles.disabled
      ]}
    >
      {current?.leading}
      <Text
        size={wrap ? 'sm' : 'base'}
        color={current ? 'foreground' : 'mutedForeground'}
        numberOfLines={wrap ? undefined : 1}
        style={styles.rowText}
      >
        {current?.label ?? placeholder ?? ''}
      </Text>
      <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
    </Pressable>
  )
}

/** SelectMany is Select for several options at once. It grows with what is chosen. */
export function SelectMany<T>({
  value,
  options,
  onChange,
  title,
  disabled,
  invalid,
  empty
}: Pick<SelectProps<T>, 'options' | 'title' | 'disabled' | 'invalid'> & {
  value: T[]
  onChange: (value: T[]) => void
  /** Said in the list when there is nothing to choose. */
  empty?: string
}) {
  const styles = useStyles()
  const names = options
    .filter((option) => value.includes(option.value))
    .map(({ label }) => label)
    .join(', ')
  return (
    <Pressable
      disabled={disabled}
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={{ text: names }}
      accessibilityState={{ disabled }}
      onPress={async () => {
        const marked = await pickMany({ title, options, selected: value, empty })
        if (marked) onChange(marked)
      }}
      style={({ pressed }) => [
        styles.select,
        styles.many,
        invalid && styles.invalid,
        pressed && styles.pressedField,
        disabled && styles.disabled
      ]}
    >
      <Text size="base" color={names ? 'foreground' : 'mutedForeground'} style={styles.rowText}>
        {names || title}
      </Text>
      <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  menu: { paddingHorizontal: space(2), paddingTop: space(2) },
  separator: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: space(1),
    marginHorizontal: space(2)
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 48,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: radius.xl,
    borderCurve: 'continuous'
  },
  rowText: { flex: 1 },
  pressed: { backgroundColor: colors.chatHover },
  disabled: { opacity: 0.5 },
  footer: { paddingHorizontal: space(4), paddingTop: space(3) },
  search: { marginHorizontal: space(4), marginTop: space(2) },
  list: { flexShrink: 1 },
  empty: { paddingVertical: space(6) },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 40,
    paddingHorizontal: space(3.5),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input
  },
  wrap: { paddingVertical: space(2) },
  // As tall as the other fields while the names fit in one line.
  many: { paddingVertical: 7 },
  invalid: { borderColor: colors.destructive },
  pressedField: { backgroundColor: colors.chatHover }
}))
