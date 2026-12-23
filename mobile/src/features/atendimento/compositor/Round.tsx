import { use, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, type ColorName } from '@/theme'
import { touched } from '@/ui/anchor'
import { Glass, hasGlass, OnGlass } from '@/ui/Glass'
import { Spinner } from '@/ui/Spinner'

/** The height of the composer's buttons, and of a field with one line. */
export const ROUND = 40
/** What a finger needs around it. */
const REACH = (44 - ROUND) / 2

interface Props {
  icon: IconName
  /** What the button does, for who does not see the icon. */
  label: string
  /** How large the icon is. */
  size?: number
  color?: ColorName
  /** What sends, in the colour of the app. */
  main?: boolean
  loading?: boolean
  disabled?: boolean
  onPress?: () => void
  onLongPress?: () => void
  children?: ReactNode
}

/** Round is a circle of glass, such as the ones beside the field. On glass it only has its icon, or its colour. */
export function Round({
  icon,
  label,
  size = 22,
  color = 'foreground',
  main,
  loading,
  disabled,
  onPress,
  onLongPress,
  children
}: Props) {
  const styles = useStyles()
  const onGlass = use(OnGlass)
  const inactive = disabled || loading
  // Glass may not fade: when it cannot be used it loses its colour, and what is on it fades.
  const isFilled = main && (onGlass || !disabled)
  const shown = isFilled ? 'primaryForeground' : disabled ? 'mutedForeground' : color
  const content = loading ? (
    <Spinner size={20} color={shown} />
  ) : (
    <Icon name={icon} size={size} color={shown} />
  )
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress?.()
      }}
      onLongPress={onLongPress}
      disabled={inactive}
      hitSlop={REACH}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      style={({ pressed }) => pressed && (onGlass || !hasGlass) && styles.pressed}
    >
      {onGlass ? (
        <View style={[styles.circle, isFilled && styles.main, disabled && styles.faded]}>
          {content}
        </View>
      ) : (
        <Glass
          interactive={!inactive}
          tint={isFilled ? 'primary' : undefined}
          style={styles.circle}
        >
          <View style={disabled && styles.faded}>{content}</View>
        </Glass>
      )}
      {children}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  circle: {
    width: ROUND,
    height: ROUND,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: ROUND / 2
  },
  main: { backgroundColor: colors.primary },
  faded: { opacity: 0.4 },
  pressed: { opacity: 0.6 }
}))
