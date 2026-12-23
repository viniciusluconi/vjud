import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, type ColorName } from '@/theme'
import { touched } from '@/ui/anchor'
import { Spinner } from '@/ui/Spinner'

/** The composer's measures, as WhatsApp's on the iPhone: a field with one line, and what a button takes beside it. */
export const FIELD = 32
export const SLOT = 44
/** The circle of what sends and of what records. */
export const CIRCLE = 32

interface Props {
  icon: IconName
  /** What the button does, for who does not see the icon. */
  label: string
  /** How large the icon is. */
  size?: number
  color?: ColorName
  /** What sends or records: in a circle of the colour of the app. */
  main?: boolean
  loading?: boolean
  disabled?: boolean
  onPress?: () => void
  onLongPress?: () => void
  children?: ReactNode
}

/** Round is a button beside the field, or in it: only its icon, or a filled circle for the main one. */
export function Round({
  icon,
  label,
  main,
  size = main ? 19 : 26,
  color = 'foreground',
  loading,
  disabled,
  onPress,
  onLongPress,
  children
}: Props) {
  const styles = useStyles()
  const inactive = disabled || loading
  const shown = main ? 'primaryForeground' : color
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress?.()
      }}
      onLongPress={onLongPress}
      disabled={inactive}
      hitSlop={{ top: (SLOT - CIRCLE) / 2, bottom: (SLOT - CIRCLE) / 2 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      style={({ pressed }) => [styles.slot, pressed && styles.pressed]}
    >
      <View style={[styles.circle, main && styles.main, disabled && styles.faded]}>
        {loading ? (
          <Spinner size={18} color={shown} />
        ) : (
          <Icon name={icon} size={size} color={shown} />
        )}
      </View>
      {children}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  slot: { width: SLOT, height: CIRCLE, alignItems: 'center', justifyContent: 'center' },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: CIRCLE / 2
  },
  main: { backgroundColor: colors.primary },
  faded: { opacity: 0.4 },
  pressed: { opacity: 0.5 }
}))
