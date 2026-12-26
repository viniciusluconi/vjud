import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, type ColorName } from '@/theme'
import { touched } from '@/ui/anchor'
import { Glass } from '@/ui/Glass'
import { Spinner } from '@/ui/Spinner'

// The composer's measures, as WhatsApp's on the iPhone: pieces of glass over the conversation, one beside the other.

/** The field with one line, and a button by itself. */
export const FIELD = 40
export const CIRCLE = 40
/** What a button takes in the field. */
export const SLOT = 44
/** Between the pieces, and from them to the sides of the screen. */
export const GAP = 8
export const EDGE = 16
export const barPadding = { paddingTop: 6, paddingBottom: 8 } as const
/** What the bar takes of the screen with one line in the field. */
export const BAR_HEIGHT = barPadding.paddingTop + FIELD + barPadding.paddingBottom

/** The icons of the bar, which WhatsApp draws at 24. */
const SIZES: Partial<Record<IconName, number>> = {
  'add-rounded': 24,
  'keyboard-outline-rounded': 24,
  'mic-outline-rounded': 24,
  'mood-outline-rounded': 24,
  'photo-camera-outline-rounded': 24,
  'send-rounded': 24
}

interface Props {
  icon: IconName
  /** What the button does, for who does not see the icon. */
  label: string
  /** How large the icon is. */
  size?: number
  color?: ColorName
  /** What sends or records: in a circle of the colour of the conversation. */
  main?: boolean
  /** A piece of the bar by itself. Without it, it is in another one, such as the field. */
  alone?: boolean
  loading?: boolean
  disabled?: boolean
  onPress?: () => void
  onLongPress?: () => void
  children?: ReactNode
}

/** Round is a button of the composer: only its icon in the field, and a circle of glass beside it. */
export function Round({
  icon,
  label,
  main,
  alone,
  size = SIZES[icon] ?? 26,
  color = 'foreground',
  loading,
  disabled,
  onPress,
  onLongPress,
  children
}: Props) {
  const styles = useStyles()
  const inactive = disabled || loading
  // Glass may not fade: without its colour, it is the icon that says that it is not to be used.
  const colorless = alone && disabled && !loading
  const shown = !main ? color : colorless ? 'mutedForeground' : 'chatAccentForeground'
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress?.()
      }}
      onLongPress={onLongPress}
      disabled={inactive}
      hitSlop={alone ? GAP / 2 : { top: (SLOT - CIRCLE) / 2, bottom: (SLOT - CIRCLE) / 2 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      style={alone ? undefined : styles.slot}
    >
      {({ pressed }) => {
        const drawing = (
          <View style={[pressed && styles.pressed, disabled && !main && styles.faded]}>
            {loading ? (
              <Spinner size={18} color={shown} />
            ) : (
              <Icon name={icon} size={size} color={shown} />
            )}
          </View>
        )
        return (
          <>
            {alone ? (
              <Glass
                interactive={!inactive}
                tint={main && !colorless ? 'chatAccent' : undefined}
                style={styles.circle}
              >
                {drawing}
              </Glass>
            ) : (
              <View style={[styles.circle, main && styles.main, main && disabled && styles.faded]}>
                {drawing}
              </View>
            )}
            {children}
          </>
        )
      }}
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
  main: { backgroundColor: colors.chatAccent },
  faded: { opacity: 0.4 },
  pressed: { opacity: 0.5 }
}))
