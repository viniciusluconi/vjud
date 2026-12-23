import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react'
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { shadows } from '@/theme/effects'
import { Text } from './Text'

// Around the 18 points of the drawing, for a target of 44.
const HIT = 13

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  label?: string
}

/** Checkbox is the web's 18-point square. */
export function Checkbox({
  checked,
  onChange,
  disabled,
  label,
  size = 18
}: ToggleProps & { size?: number }) {
  const styles = useStyles()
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
      style={[
        styles.box,
        { width: size, height: size },
        checked && styles.boxOn,
        disabled && styles.disabled
      ]}
    >
      {checked ? <Icon name="check-rounded" size={size - 4} color="primaryForeground" /> : null}
    </Pressable>
  )
}

/** CheckLine is a confirmation: a checkbox with its text, which can be touched too. */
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
      <View
        style={[styles.box, styles.lineBox, checked && styles.boxOn, disabled && styles.disabled]}
      >
        {checked ? <Icon name="check-rounded" size={14} color="primaryForeground" /> : null}
      </View>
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

/** Switch turns something on or off at once. */
export function Switch({ checked, onChange, disabled, label }: ToggleProps) {
  const styles = useStyles()
  const { colors } = useTheme()
  const position = useSharedValue(checked ? 1 : 0)
  useEffect(() => {
    position.set(withTiming(checked ? 1 : 0, { duration: 150 }))
  }, [checked, position])
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: position.get() * 16 }] }))
  return (
    <Pressable
      onPress={() => {
        haptics.selection()
        onChange(!checked)
      }}
      disabled={disabled}
      hitSlop={HIT}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      style={[
        styles.track,
        { backgroundColor: checked ? colors.primary : colors.input },
        disabled && styles.disabled
      ]}
    >
      <Animated.View style={[styles.thumb, thumb]} />
    </Pressable>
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
  /** Shares the width between the tabs instead of scrolling. */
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

/** Tabs are pills inside a track. When they do not fit they scroll to the edges of the screen. */
export function Tabs<T extends string>({ items, value, onChange, fill, style }: TabsProps<T>) {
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

/** Chip is a filter above a list, such as an inbox's. */
export function Chip({
  label,
  active,
  onPress,
  leading
}: {
  label: string
  active?: boolean
  onPress: () => void
  leading?: ReactNode
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => {
        haptics.selection()
        onPress()
      }}
      hitSlop={{ top: 4, bottom: 4 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: Boolean(active) }}
      style={[styles.chip, active && styles.chipActive]}
    >
      {leading}
      <Text
        size="13"
        weight={active ? 'medium' : 'normal'}
        color={active ? 'primaryForeground' : 'mutedForeground'}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  box: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    borderWidth: 2,
    borderColor: withAlpha(colors.mutedForeground, 0.7)
  },
  boxOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space(2.5),
    paddingVertical: space(1)
  },
  lineBox: { marginTop: 1 },
  lineText: { flex: 1, gap: space(1) },
  disabled: { opacity: 0.5 },
  track: { width: 36, height: 20, borderRadius: 999, padding: 2 },
  thumb: {
    width: 16,
    height: 16,
    borderRadius: 999,
    backgroundColor: colors.background,
    boxShadow: shadows.small
  },
  tabsScroll: { flexGrow: 0, marginHorizontal: -space(4) },
  tabsContent: { paddingHorizontal: space(4) },
  tabs: {
    flexDirection: 'row',
    minHeight: 40,
    padding: space(1),
    borderRadius: 999,
    backgroundColor: colors.muted
  },
  tabsFill: { alignSelf: 'stretch' },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1.5),
    minHeight: 32,
    paddingHorizontal: space(3.5),
    borderRadius: 999
  },
  tabFill: { flex: 1, paddingHorizontal: space(1) },
  tabActive: { backgroundColor: colors.background, boxShadow: shadows.small },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 36,
    paddingHorizontal: space(3),
    borderRadius: 999,
    backgroundColor: colors.chatHover
  },
  chipActive: { backgroundColor: colors.primary }
}))
