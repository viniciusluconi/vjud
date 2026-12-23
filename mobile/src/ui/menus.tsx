import { useState, type ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { symbols } from '@/icons/symbols'
import { haptics } from '@/lib/haptics'
import { foldText } from '@web/viajud/text'
import { createStyles, greyFill, radius, space, useTheme, type ColorName } from '@/theme'
import {
  ContextMenu,
  hasMenus,
  hasNativeViews,
  openMenu,
  type MenuEntry
} from '../../modules/visualizador'
import { lastTouched, touched } from './anchor'
import { IconButton, type ButtonVariant } from './Button'
import { Dialog } from './Dialog'
import { Field, Input, SearchField } from './Input'
import { present, whileOpen, type OverlayProps } from './overlay'
import { Question } from './Question'
import { Sheet } from './Sheet'
import { SheetList, SheetScroll } from './SheetFrame'
import { Text } from './Text'

// ---------------------------------------------------------------- menu

export interface MenuItem {
  label: string
  icon?: IconName
  /** In the place of the icon, for a drawing that is not one of the iPhone's symbols. */
  leading?: ReactNode
  /** Under the label, in small text. */
  hint?: string
  destructive?: boolean
  disabled?: boolean
  checked?: boolean
  onPress: () => void
}

/** Begins a group, with its name over it. */
interface MenuHeading {
  heading: string
}

type MenuItems = (MenuItem | MenuHeading | false | null | undefined | 'separator')[]

interface MenuOptions {
  title?: string
  description?: string
  /** Groups are split by a line or by a heading. Falsy entries are left out. */
  items: MenuItems
}

/** forIPhone gives a menu as the iPhone's own takes it. Nothing when it has a drawing that is not a symbol. */
function forIPhone(items: MenuItems) {
  const chosen: MenuItem[] = []
  const entries: MenuEntry[] = []
  let group = 0
  let heading: string | undefined
  for (const item of items) {
    if (item === 'separator' || (item && 'heading' in item)) {
      group++
      heading = item === 'separator' ? undefined : item.heading
    } else if (item) {
      if (item.leading) return undefined
      chosen.push(item)
      entries.push({
        label: item.label,
        symbol: item.icon && symbols[item.icon],
        hint: item.hint,
        isDestructive: item.destructive,
        isDisabled: item.disabled,
        isChecked: item.checked,
        group,
        heading
      })
    }
  }
  return { chosen, entries }
}

/**
 * showMenu opens the iPhone's menu out of the button just pressed, and runs the entry that is chosen. When no button
 * was pressed, or before iOS 17.4, the menu is a sheet.
 */
export async function showMenu(options: MenuOptions) {
  const button = hasMenus ? lastTouched() : undefined
  const menu = button === undefined ? undefined : forIPhone(options.items)
  if (button !== undefined && menu) {
    const title = [options.title, options.description].filter(Boolean).join('\n')
    const place = await whileOpen(openMenu(button, title, menu.entries))
    // When the iPhone could not open it, the sheet does.
    if (place !== undefined) return menu.chosen[place]?.onPress()
  }
  haptics.light()
  const chosen = await present<MenuItem>((overlay) => <MenuSheet {...overlay} {...options} />)
  chosen?.onPress()
}

/**
 * WithMenu opens a menu when what is in it is held: the iPhone lifts it and puts the menu beside it. Where the
 * iPhone's own does not exist, `children` gets what to do on a long press.
 */
export function WithMenu({
  items,
  surface,
  radius: corners,
  children
}: {
  items: MenuItems
  /** Behind it while it is lifted. */
  surface?: ColorName
  radius?: number
  children: (onLongPress?: () => void) => ReactNode
}) {
  const { colors } = useTheme()
  const menu = hasNativeViews ? forIPhone(items) : undefined
  if (!menu) return children(() => void showMenu({ items }))
  return (
    <ContextMenu
      entries={menu.entries}
      surface={surface && colors[surface]}
      radius={corners}
      onChoose={(label) => menu.chosen.find((item) => item.label === label)?.onPress()}
    >
      {children()}
    </ContextMenu>
  )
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
      <SheetScroll contentContainerStyle={styles.menu}>
        {items.map((item, index) =>
          !item ? null : item === 'separator' ? (
            <View key={index} style={styles.separator} />
          ) : 'heading' in item ? (
            <Text
              key={index}
              weight="semibold"
              color="mutedForeground"
              accessibilityRole="header"
              style={styles.heading}
            >
              {item.heading}
            </Text>
          ) : (
            <MenuRow key={index} {...item} onPress={() => close(item)} />
          )
        )}
      </SheetScroll>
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
      {icon ? <Icon name={icon} size={26} color={color} /> : null}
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

/** confirm asks before doing something, with the iPhone's own alert. False when the person gives up. */
export async function confirm({ variant, cancel, ...options }: Omit<ConfirmOptions, 'field'>) {
  const question = {
    ...options,
    cancel: cancel ?? t('globals.messages.cancel'),
    isDestructive: variant === 'destructive'
  }
  const sure = await present<true | string>((overlay) =>
    hasNativeViews ? (
      <Question {...overlay} {...question} />
    ) : (
      <ConfirmBox {...overlay} {...options} variant={variant} cancel={cancel} />
    )
  )
  return sure !== undefined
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
      action={{ label: action, variant, disabled: !ready, onPress: () => close(text.trim()) }}
      cancel={{ label: cancel, onPress: () => close() }}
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
      action={
        <IconButton
          header
          variant="default"
          icon="check-rounded"
          label={t('globals.messages.save')}
          onPress={() => close(marked)}
        />
      }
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
      <SheetList
        data={shown}
        keyExtractor={(_, index) => String(index)}
        style={styles.list}
        contentContainerStyle={styles.menu}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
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

/** choose takes the iPhone's menu for a few options, and a sheet for many or for the ones with a drawing. */
export async function choose<T>(options: PickOptions<T> & { selected?: T }) {
  const few = options.options.length > 0 && options.options.length < SEARCH_FROM
  if (!hasMenus || !few || options.options.some(({ leading }) => leading)) return pickOne(options)
  let chosen: T | undefined
  await showMenu({
    items: options.options.map(({ value, ...option }) => ({
      ...option,
      checked: value === options.selected,
      onPress: () => (chosen = value)
    }))
  })
  return chosen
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
      onPress={async (event) => {
        touched(event)
        const chosen = await choose({ title, options, selected: current?.value })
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
  menu: { paddingHorizontal: space(2), paddingTop: space(1) },
  separator: {
    height: 0.5,
    backgroundColor: colors.border,
    marginVertical: space(1.5),
    marginHorizontal: space(3)
  },
  heading: { paddingHorizontal: space(3), paddingTop: space(4), paddingBottom: space(1) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3.5),
    minHeight: 52,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderRadius: 26,
    borderCurve: 'continuous'
  },
  rowText: { flex: 1 },
  pressed: { backgroundColor: greyFill(colors) },
  disabled: { opacity: 0.4 },
  search: { marginHorizontal: space(4), marginBottom: space(1) },
  list: { flexShrink: 1 },
  empty: { paddingVertical: space(6) },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 44,
    paddingHorizontal: space(3.5),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: greyFill(colors)
  },
  wrap: { paddingVertical: space(2) },
  // As tall as the other fields while the names fit in one line.
  many: { paddingVertical: space(2.5) },
  invalid: { borderColor: colors.destructive },
  pressedField: { opacity: 0.6 }
}))
