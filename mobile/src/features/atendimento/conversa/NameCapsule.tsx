import { useEffect, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming
} from 'react-native-reanimated'

import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { touched } from '@/ui/anchor'
import { Glass } from '@/ui/Glass'
import { Text } from '@/ui/Text'

/** The size of the photo in it. */
export const CAPSULE_PHOTO = 36

const DETAIL = 16
/** How long the second line is there before it leaves the name alone, and how long that takes. */
const DETAIL_STAYS_MS = 5000
const DETAIL_LEAVES_MS = 400

interface Props {
  photo: ReactNode
  name: string
  /** The second line, such as an address. */
  detail?: string
  /** The second line says what the other side is doing now. */
  typing?: boolean
  /** The second line is only there for a moment, and then the name takes the middle. */
  passing?: boolean
  /** At the end, such as what says that there is something to choose. */
  trailing?: ReactNode
  /** What a touch does, for who does not see the screen. */
  accessibilityHint?: string
  onPress?: () => void
}

/**
 * NameCapsule says, in the bar of a chat, who it is with: a photo, a name and a second line in a piece of glass, as in
 * WhatsApp, as tall as the buttons beside it and as wide as what it says.
 */
export function NameCapsule({
  photo,
  name,
  detail,
  typing,
  passing,
  trailing,
  accessibilityHint,
  onPress
}: Props) {
  const styles = useStyles()
  const reduceMotion = useReducedMotion()
  const leaves = Boolean(passing && detail && !typing)
  const gone = useSharedValue(0)
  useEffect(() => {
    gone.set(0)
    if (!leaves) return
    gone.set(
      withDelay(DETAIL_STAYS_MS, withTiming(1, { duration: reduceMotion ? 0 : DETAIL_LEAVES_MS }))
    )
  }, [gone, leaves, detail, reduceMotion])
  // First the second line fades, and then the name comes down to the middle. The glass stays as wide as it was.
  const lowered = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(gone.get(), [0.5, 1], [0, DETAIL / 2], 'clamp') }]
  }))
  const faded = useAnimatedStyle(() => ({
    opacity: interpolate(gone.get(), [0, 0.5], [1, 0], 'clamp')
  }))
  return (
    <Glass interactive={Boolean(onPress)} style={styles.capsule}>
      <Pressable
        disabled={!onPress}
        onPress={(event) => {
          touched(event)
          onPress?.()
        }}
        accessibilityRole={onPress ? 'button' : 'header'}
        accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
        accessibilityHint={accessibilityHint}
        style={({ pressed }) => [styles.content, pressed && styles.pressed]}
      >
        {photo}
        <View style={styles.names}>
          <Animated.View style={lowered}>
            <Text weight="semibold" allowFontScaling={false} numberOfLines={1} style={styles.name}>
              {name}
            </Text>
          </Animated.View>
          {detail ? (
            <Animated.View style={faded}>
              <Text
                size="12"
                allowFontScaling={false}
                numberOfLines={1}
                style={[styles.detail, typing && styles.typing]}
              >
                {detail}
              </Text>
            </Animated.View>
          ) : null}
        </View>
        {trailing}
      </Pressable>
    </Glass>
  )
}

const useStyles = createStyles(() => ({
  capsule: { alignSelf: 'flex-start', maxWidth: '100%' },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingLeft: 4,
    paddingRight: space(3)
  },
  pressed: { opacity: 0.5 },
  names: { flexShrink: 1, minWidth: 0 },
  // As in the iPhone's own bars, these do not follow the size chosen for the texts.
  name: { fontSize: 15, lineHeight: 18 },
  detail: { lineHeight: DETAIL },
  typing: fonts.italic
}))
