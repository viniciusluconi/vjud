import { Pressable } from 'react-native'

import { createStyles, greyFill, space, withAlpha } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { bubble } from './Bubble'

/** BubbleButton is one of the rows at the end of a bubble that asks something, as those of a business in WhatsApp. */
export function BubbleButton({
  label,
  strong,
  destructive,
  last,
  loading,
  disabled,
  onPress
}: {
  label: string
  /** The one that is expected. */
  strong?: boolean
  destructive?: boolean
  /** Its corners are the bubble's. */
  last?: boolean
  loading?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      style={({ pressed }) => [styles.button, last && styles.last, pressed && styles.pressed]}
    >
      {loading ? (
        <Spinner size={20} />
      ) : (
        <Text
          size="base"
          weight={strong ? 'semibold' : 'normal'}
          color={destructive ? 'destructive' : 'link'}
          align="center"
          style={disabled && styles.disabled}
        >
          {label}
        </Text>
      )}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  button: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    borderTopWidth: 0.5,
    borderTopColor: withAlpha(colors.foreground, 0.15)
  },
  last: { borderBottomLeftRadius: bubble.radius, borderBottomRightRadius: bubble.radius },
  pressed: { backgroundColor: greyFill(colors) },
  disabled: { opacity: 0.4 }
}))
