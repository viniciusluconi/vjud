import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react'
import {
  Pressable,
  Switch as NativeSwitch,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle
} from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, greyFill, space, useTheme, withAlpha } from '@/theme'
import { shadows } from '@/theme/effects'
import { hasNativeViews, Segments } from '../../modules/visualizador'
import { touched } from './anchor'
import { Text } from './Text'

// Around the 22 points of the drawing, for a target of 44.
const HIT = 11
const MARK = 22

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  label?: string
}

/** Mark is the circle the iPhone fills with a check beside what is chosen. */
export function Mark({ checked, disabled }: { checked: boolean; disabled?: boolean }) {
  const styles = useStyles()
  return (
    <View style={[styles.mark, checked && styles.markOn, disabled && styles.disabled]}>
      {checked ? (
        <Icon name="check-rounded" size={16} color="primaryForeground" weight="700" />
      ) : null}
    </View>
  )
}

/** Checkbox is a mark that is touched. */
export function Checkbox({ checked, onChange, disabled, label }: ToggleProps) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection()
        onChange(!checked)
      }}
      disabled={disabled}
      hitSlop={HIT}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
    >
      <Mark checked={checked} disabled={disabled} />
    </Pressable>
  )
}

/** CheckLine is a confirmation: a mark with its text, which can be touched too. */
export function CheckLine({
  checked,
  onChange,
  disabled,
  label,
  hint,
  children
}: ToggleProps & {
  label: string
  hint?: string
  /** Drawn in place of the label, when it has parts in bold. The label is still what is read aloud. */
  children?: ReactNode
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => {
        haptics.selection()
        onChange(!checked)
      }}
      disabled={disabled}
      hitSlop={{ top: 8, bottom: 8 }}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked, disabled }}
      style={styles.line}
    >
      <Mark checked={checked} disabled={disabled} />
      <View style={styles.lineText}>
        <Text style={disabled && styles.disabled}>{children ?? label}</Text>
        {hint ? (
          <Text size="xs" color="mutedForeground">
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  )
}

/** Switch is the iPhone's own: it turns something on or off at once. */
export function Switch({ checked, onChange, disabled, label }: ToggleProps) {
  const { colors } = useTheme()
  return (
    <NativeSwitch
      value={checked}
      onValueChange={onChange}
      disabled={disabled}
      trackColor={{ true: colors.primary }}
      accessibilityLabel={label}
    />
  )
}

export interface TabItem<T extends string> {
  value: T
  label: string
  /** A text when it is not exact, such as "30+". */
  count?: number | string
  icon?: IconName
  /** What it says to who does not see the screen, when the label alone is not enough. */
  accessibilityLabel?: string
}

interface TabsProps<T extends string> {
  items: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  /** Shares the width between the tabs instead of scrolling: up to five, with short names. */
  fill?: boolean
  style?: StyleProp<ViewStyle>
}

interface TabBar {
  scroller: ComponentRef<typeof ScrollView> | null
  width: number
  contentWidth: number
  tabs: Record<string, { x: number; width: number } | undefined>
  /** The open tab was already brought into view, so later changes of size leave the bar where it is. */
  placed: boolean
}

/** showTab scrolls a bar wider than the screen until one of its tabs is in the middle. */
function showTab(bar: TabBar, value: string, animated: boolean) {
  const tab = bar.tabs[value]
  const hidden = bar.contentWidth - bar.width
  if (!tab || !bar.width || hidden <= 0) return
  const x = space(4) + tab.x + tab.width / 2 - bar.width / 2
  bar.scroller?.scrollTo({ x: Math.max(0, Math.min(x, hidden)), animated })
  bar.placed = true
}

// The iPhone has no word for a tab, an entry of a menu or a field that opens a list: each one is a button there, and
// what is chosen or open comes from its state and its label.

/**
 * Tabs choose between a few views of the same thing. The ones that fit are the iPhone's segmented control; the others
 * are drawn as it is, and scroll to the edges of the screen.
 */
export const Tabs = <T extends string>(props: TabsProps<T>) =>
  props.fill && hasNativeViews ? <OwnTabs {...props} /> : <DrawnTabs {...props} />

const OwnTabs = <T extends string>({ items, value, onChange, style }: TabsProps<T>) => {
  const styles = useStyles()
  return (
    <Segments
      labels={items.map(({ label, count }) => (count === undefined ? label : `${label} ${count}`))}
      selected={items.findIndex((item) => item.value === value)}
      onChoose={(index) => {
        haptics.selection()
        onChange(items[index]!.value)
      }}
      style={[styles.segments, style]}
    />
  )
}

function DrawnTabs<T extends string>({ items, value, onChange, fill, style }: TabsProps<T>) {
  const styles = useStyles()
  const bar = useRef<TabBar>({ scroller: null, width: 0, contentWidth: 0, tabs: {}, placed: false })
  useEffect(() => showTab(bar.current, value, true), [value])
  const measured = (change: Partial<TabBar>) => {
    Object.assign(bar.current, change)
    if (!bar.current.placed) showTab(bar.current, value, false)
  }
  const track = (
    <View style={[styles.tabs, fill && styles.tabsFill]}>
      {items.map((item) => {
        const active = item.value === value
        return (
          <Pressable
            key={item.value}
            onPress={() => {
              if (active) return
              haptics.selection()
              onChange(item.value)
            }}
            onLayout={({ nativeEvent: { layout } }) =>
              measured({ tabs: { ...bar.current.tabs, [item.value]: layout } })
            }
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="button"
            accessibilityLabel={
              item.accessibilityLabel ??
              (item.count === undefined ? item.label : `${item.label}, ${item.count}`)
            }
            accessibilityState={{ selected: active }}
            style={[styles.tab, fill && styles.tabFill, active && styles.tabActive]}
          >
            {item.icon ? (
              <Icon name={item.icon} size={14} color={active ? 'foreground' : 'mutedForeground'} />
            ) : null}
            <Text
              weight="medium"
              color={active ? 'foreground' : 'mutedForeground'}
              numberOfLines={1}
            >
              {item.label}
            </Text>
            {item.count === undefined ? null : (
              <Text weight="medium" color="mutedForeground" tabular>
                {item.count}
              </Text>
            )}
          </Pressable>
        )
      })}
    </View>
  )
  if (fill) return <View style={style}>{track}</View>
  return (
    <ScrollView
      ref={(scroller) => {
        bar.current.scroller = scroller
      }}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollsToTop={false}
      style={[styles.tabsScroll, style]}
      contentContainerStyle={styles.tabsContent}
      keyboardShouldPersistTaps="handled"
      onLayout={({ nativeEvent }) => measured({ width: nativeEvent.layout.width })}
      onContentSizeChange={(contentWidth) => measured({ contentWidth })}
    >
      {track}
    </ScrollView>
  )
}

/** Chip is a choice above a list, such as one of the lists of conversations. */
export function Chip({
  label,
  accessibilityLabel = label,
  icon,
  count,
  active,
  removes,
  onPress,
  onLongPress
}: {
  /** Nothing is written when it is not there, only the icon drawn. */
  label?: string
  /** What it says to who does not see the screen, when the label is short for it. */
  accessibilityLabel?: string
  icon?: IconName
  count?: number | string
  active?: boolean
  /** A touch takes it off: it ends with an X. */
  removes?: boolean
  onPress: () => void
  onLongPress?: () => void
}) {
  const styles = useStyles()
  const color = active ? 'primary' : 'mutedForeground'
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        haptics.selection()
        onPress()
      }}
      onLongPress={onLongPress}
      hitSlop={{ top: 6, bottom: 6 }}
      accessibilityRole="button"
      accessibilityLabel={[accessibilityLabel, count].filter(Boolean).join(', ')}
      accessibilityState={{ selected: Boolean(active) }}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        pressed && styles.chipPressed
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={label ? color : 'foreground'} /> : null}
      {label ? (
        <Text weight="semibold" color={color} numberOfLines={1} style={styles.chipText}>
          {label}
        </Text>
      ) : null}
      {count === undefined ? null : (
        <Text size="xs" weight="semibold" color={color} tabular>
          {count}
        </Text>
      )}
      {removes ? <Icon name="close-rounded" size={12} color={color} /> : null}
    </Pressable>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  mark: {
    width: MARK,
    height: MARK,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: MARK / 2,
    borderWidth: 1.5,
    borderColor: withAlpha(colors.mutedForeground, 0.5)
  },
  markOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(3),
    paddingVertical: space(1.5)
  },
  lineText: { flex: 1, gap: space(1) },
  disabled: { opacity: 0.4 },
  segments: { height: 36 },
  tabsScroll: { flexGrow: 0, marginHorizontal: -space(4) },
  tabsContent: { paddingHorizontal: space(4) },
  tabs: {
    flexDirection: 'row',
    minHeight: 36,
    padding: 3,
    borderRadius: 999,
    backgroundColor: greyFill(colors)
  },
  tabsFill: { alignSelf: 'stretch' },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1.5),
    minHeight: 30,
    paddingHorizontal: space(3.5),
    borderRadius: 999
  },
  tabFill: { flex: 1, paddingHorizontal: space(1) },
  tabActive: {
    backgroundColor: scheme === 'dark' ? withAlpha(colors.mutedForeground, 0.35) : colors.card,
    boxShadow: shadows.small
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 32,
    maxWidth: 240,
    paddingHorizontal: space(3),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border
  },
  chipText: { flexShrink: 1 },
  chipActive: { backgroundColor: colors.accent, borderColor: withAlpha(colors.primary, 0.25) },
  chipPressed: { opacity: 0.6 }
}))
