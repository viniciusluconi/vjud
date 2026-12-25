import { Pressable } from 'react-native'

import { createStyles } from '@/theme'
import { Text } from '@/ui/Text'

const HEIGHT = 25
/** How much of it is over the bubble: no more than what is free under the time. */
const OVER = 6

/** The room it takes under the bubble. */
export const CAPSULE_ROOM = HEIGHT - OVER

/** ReactionCapsule hangs from the bottom of a bubble, with the reactions to it. */
export function ReactionCapsule({
  emojis,
  total = 1,
  label,
  onPress
}: {
  /** Each once. */
  emojis: string[]
  /** How many reactions there are. */
  total?: number
  label: string
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.capsule, pressed && styles.pressed]}
    >
      {emojis.slice(0, 3).map((emoji) => (
        <Text key={emoji} allowFontScaling={false} style={styles.emoji}>
          {emoji}
        </Text>
      ))}
      {total > 1 ? (
        <Text size="xs" color="mutedForeground" tabular style={styles.total}>
          {total}
        </Text>
      ) : null}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  capsule: {
    position: 'absolute',
    left: 10,
    bottom: -CAPSULE_ROOM,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: HEIGHT,
    paddingHorizontal: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.chatWallpaper,
    backgroundColor: colors.chatBubbleIn
  },
  pressed: { opacity: 0.6 },
  emoji: { fontSize: 15, lineHeight: 20 },
  total: { paddingHorizontal: 2 }
}))
