import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { touched } from './anchor'
import { Glass } from './Glass'
import { Spinner } from './Spinner'
import { Text } from './Text'

/** ActionBar comes up at the end of the screen while several things are chosen, with what is done to all of them. */
export function ActionBar({
  inset = true,
  children
}: {
  /** It leaves by itself the room of the end of the iPhone's screen. */
  inset?: boolean
  children: ReactNode
}) {
  const styles = useStyles()
  const { bottom } = useSafeAreaInsets()
  return (
    <Animated.View
      entering={SlideInDown.duration(300)}
      exiting={SlideOutDown.duration(200)}
      pointerEvents="box-none"
      style={[styles.place, { paddingBottom: inset ? Math.max(bottom, space(4)) : space(2) }]}
    >
      <Glass style={styles.bar}>{children}</Glass>
    </Animated.View>
  )
}

/** BarAction is one of the things in an ActionBar: an icon and a word. */
export function BarAction({
  icon,
  word,
  label = word,
  disabled,
  busy,
  onPress
}: {
  icon: IconName
  /** Short, beside the icon. */
  word: string
  /** All of it, for who does not see the screen. */
  label?: string
  disabled?: boolean
  busy?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress()
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      {/* Glass, around it, may not fade: only what is on it. */}
      <View style={[styles.content, disabled && !busy && styles.disabled]}>
        {busy ? <Spinner size={20} color="foreground" /> : <Icon name={icon} size={20} />}
        <Text weight="medium" numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {word}
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles(() => ({
  // As wide as the tabs.
  place: { paddingHorizontal: 21 },
  bar: { flexDirection: 'row', minHeight: 52, paddingHorizontal: space(1) },
  action: { flex: 1, minHeight: 44, justifyContent: 'center' },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1.5)
  },
  pressed: { opacity: 0.5 },
  disabled: { opacity: 0.4 }
}))
