import type { ReactNode } from 'react'
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, easing, space, type ColorName } from '@/theme'
import type { TextSize } from '@/theme/typography'
import { Spinner } from './Spinner'
import { Text } from './Text'

export type ButtonVariant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link'
export type ButtonSize = 'default' | 'sm' | 'xs' | 'lg'
export type IconButtonSize = 'icon-lg' | 'icon' | 'icon-sm' | 'icon-xs'

const FOREGROUND: Record<ButtonVariant, ColorName> = {
  default: 'primaryForeground',
  destructive: 'destructiveForeground',
  outline: 'foreground',
  secondary: 'secondaryForeground',
  ghost: 'foreground',
  link: 'mutedForeground'
}

const SIZES: Record<ButtonSize, { height: number; padding: number; text: TextSize }> = {
  default: { height: 40, padding: space(5), text: 'sm' },
  sm: { height: 32, padding: space(3.5), text: 'xs' },
  xs: { height: 28, padding: space(2.5), text: 'sm' },
  lg: { height: 44, padding: space(8), text: 'sm' }
}

const ICON_SIZES: Record<IconButtonSize, { box: number; icon: number }> = {
  'icon-lg': { box: 48, icon: 24 },
  icon: { box: 40, icon: 24 },
  'icon-sm': { box: 32, icon: 18 },
  'icon-xs': { box: 28, icon: 16 }
}

const PRESSED_SCALE = 0.97
const MIN_TARGET = 44
const press = { duration: 150, easing: Easing.bezier(...easing.out) }

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** Scales the button a little while the finger is on it, as the web does. */
function PressScale({
  style,
  onPressIn,
  onPressOut,
  still,
  ...props
}: PressableProps & {
  style?: StyleProp<ViewStyle>
  still?: boolean
}) {
  const reduceMotion = useReducedMotion()
  const scale = useSharedValue(1)
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }))
  return (
    <AnimatedPressable
      {...props}
      style={[style, animated]}
      onPressIn={(event) => {
        if (!still && !reduceMotion) scale.set(withTiming(PRESSED_SCALE, press))
        onPressIn?.(event)
      }}
      onPressOut={(event) => {
        scale.set(withTiming(1, press))
        onPressOut?.(event)
      }}
    />
  )
}

interface CommonProps {
  variant?: ButtonVariant
  loading?: boolean
  disabled?: boolean
  onPress?: () => void
  testID?: string
  style?: StyleProp<ViewStyle>
}

interface ButtonProps extends CommonProps {
  label: string
  size?: ButtonSize
  icon?: IconName
  /** Something else before the text, such as the logo of an identity provider. */
  leading?: ReactNode
  /** A number after the text, such as how many cases a filter has. */
  count?: number | string
  /** For one of a group of choices: whether it is the one in use. */
  selected?: boolean
  /** As wide as its container. */
  block?: boolean
  /** Written beside the spinner while it works, in place of the spinner alone. */
  busyLabel?: string
  /** What it says to who does not see the screen, when the label alone is not enough. */
  accessibilityLabel?: string
}

/** Button is the web's button: a pill, in its variants and sizes. */
export function Button({
  label,
  variant = 'default',
  size = 'default',
  icon,
  leading,
  count,
  selected,
  loading,
  disabled,
  block,
  busyLabel,
  style,
  accessibilityLabel = count === undefined ? label : `${label}, ${count}`,
  ...props
}: ButtonProps) {
  const styles = useStyles()
  const { height, padding, text } = SIZES[size]
  const inactive = disabled || loading
  const color = FOREGROUND[variant]
  const busy = loading && busyLabel
  return (
    <PressScale
      {...props}
      disabled={inactive}
      still={variant === 'link'}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading), selected }}
      hitSlop={Math.max(0, (MIN_TARGET - height) / 2)}
      style={[
        styles.base,
        styles[variant],
        { minHeight: height, paddingHorizontal: variant === 'link' ? 0 : padding },
        block && styles.block,
        inactive && styles.inactive,
        style
      ]}
    >
      <View style={[styles.content, loading && !busy && styles.hidden]}>
        {busy ? <Spinner size={20} color={color} /> : leading}
        {icon ? <Icon name={icon} size={16} color={color} /> : null}
        <Text
          size={text}
          weight="medium"
          color={color}
          align="center"
          style={[styles.label, variant === 'link' && styles.underlined]}
        >
          {busy || label}
        </Text>
        {count === undefined ? null : (
          <Text
            size={text}
            weight="medium"
            tabular
            color={variant === 'default' ? color : 'mutedForeground'}
          >
            {count}
          </Text>
        )}
      </View>
      {loading && !busy ? (
        <View style={styles.spinner}>
          <Spinner size={16} color={color} />
        </View>
      ) : null}
    </PressScale>
  )
}

interface IconButtonProps extends CommonProps {
  icon: IconName
  /** What the button does, for who does not see the icon. */
  label: string
  size?: IconButtonSize
  color?: ColorName
  /** A 44-point box around a 24-point icon, as in the headers. */
  header?: boolean
  /** Something it started is still going on. Unlike `loading`, it can be used meanwhile. */
  busy?: boolean
  children?: ReactNode
}

/** IconButton is a round button with only an icon. Each size has one icon size. */
export function IconButton({
  icon,
  label,
  variant = 'ghost',
  size = 'icon',
  color,
  header,
  loading,
  busy = loading,
  disabled,
  style,
  children,
  ...props
}: IconButtonProps) {
  const styles = useStyles()
  const { icon: iconSize } = ICON_SIZES[size]
  const box = header ? MIN_TARGET : ICON_SIZES[size].box
  const inactive = disabled || loading
  const tint = color ?? FOREGROUND[variant]
  return (
    <PressScale
      {...props}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(busy) }}
      hitSlop={Math.max(0, (MIN_TARGET - box) / 2)}
      style={[
        styles.base,
        styles[variant],
        { width: box, height: box },
        inactive && styles.inactive,
        style
      ]}
    >
      {busy ? (
        <Spinner size={iconSize} color={tint} />
      ) : (
        <Icon name={icon} size={iconSize} color={tint} />
      )}
      {children}
    </PressScale>
  )
}

const useStyles = createStyles((colors) => ({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  default: { backgroundColor: colors.primary },
  destructive: { backgroundColor: colors.destructive },
  outline: { borderWidth: 1, borderColor: colors.input },
  secondary: { backgroundColor: colors.secondary },
  ghost: {},
  link: {},
  block: { alignSelf: 'stretch' },
  inactive: { opacity: 0.5 },
  content: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  label: { flexShrink: 1, paddingVertical: space(1) },
  underlined: { textDecorationLine: 'underline' },
  hidden: { opacity: 0 },
  spinner: { position: 'absolute' }
}))
