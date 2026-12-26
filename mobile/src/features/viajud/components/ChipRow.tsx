import { useEffect, useEffectEvent, useRef, type ComponentRef } from 'react'
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutRectangle
} from 'react-native'

import { haptics } from '@/lib/haptics'
import { createStyles, greyFill, space, withAlpha } from '@/theme'
import { shadows } from '@/theme/effects'
import type { TabItem } from '@/ui/controls'
import { Text } from '@/ui/Text'

/**
 * ChipRow is a choice between more names than fit in the screen: a line of chips that goes to its edges, with the
 * chosen one in sight. `quiet` paints it as the iPhone's segmented control, when another line of chips comes after it.
 */
export function ChipRow<T extends string>({
  items,
  value,
  onChange,
  quiet
}: {
  items: readonly TabItem<T>[]
  value: T
  onChange: (value: T) => void
  quiet?: boolean
}) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null)
  const places = useRef<Partial<Record<T, LayoutRectangle>>>({})
  const inSight = useRef<T | null>(null)

  /** The iPhone stops at the ends of the line by itself. */
  const show = (animated: boolean) => {
    const place = places.current[value]
    if (!place || inSight.current === value) return
    scroller.current?.scrollTo({ x: Math.max(0, place.x + (place.width - width) / 2), animated })
    inSight.current = value
  }
  const showChosen = useEffectEvent(() => show(inSight.current !== null))
  useEffect(() => showChosen(), [value])

  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollsToTop={false}
      keyboardShouldPersistTaps="handled"
      style={styles.row}
      contentContainerStyle={styles.chips}
    >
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
            onLayout={({ nativeEvent }) => {
              places.current[item.value] = nativeEvent.layout
              if (active) show(false)
            }}
            hitSlop={{ top: 5, bottom: 5 }}
            accessibilityRole="button"
            accessibilityLabel={
              item.accessibilityLabel ??
              (item.count === undefined ? item.label : `${item.label}, ${item.count}`)
            }
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.chip,
              quiet ? styles.quiet : styles.outlined,
              active && !quiet && styles.active,
              pressed && !active && styles.pressed
            ]}
          >
            {quiet ? <View style={[styles.fill, active && styles.thumb]} /> : null}
            <Text
              weight={quiet ? 'medium' : 'semibold'}
              color={active ? (quiet ? 'foreground' : 'chosenForeground') : 'mutedForeground'}
              numberOfLines={1}
            >
              {item.label}
            </Text>
            {item.count === undefined ? null : (
              <Text
                weight="medium"
                color={active && !quiet ? 'chosenForeground' : 'mutedForeground'}
                tabular
              >
                {item.count}
              </Text>
            )}
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  // Room for the shadow of the chosen one, which the line would cut.
  row: { flexGrow: 0, marginHorizontal: -space(4), marginVertical: -space(1) },
  chips: { gap: space(2), paddingHorizontal: space(4), paddingVertical: space(1) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    minHeight: 32,
    paddingHorizontal: space(3),
    borderRadius: 999
  },
  outlined: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  // The fill is a veil over the page's own colour, or what goes under a line that stays would be read through it.
  quiet: { backgroundColor: colors.page },
  fill: { ...StyleSheet.absoluteFill, borderRadius: 999, backgroundColor: greyFill(colors) },
  active: { backgroundColor: colors.chosen, borderColor: 'transparent' },
  // As the piece that moves in the iPhone's segmented control.
  thumb: {
    backgroundColor: scheme === 'dark' ? withAlpha(colors.mutedForeground, 0.35) : colors.card,
    boxShadow: shadows.small
  },
  pressed: { opacity: 0.6 }
}))
