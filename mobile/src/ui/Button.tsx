import { use, type ReactNode } from 'react'
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, easing, greyFill, space, type ColorName, type TextColor } from '@/theme'
import type { TextSize } from '@/theme/typography'
import { touched } from './anchor'
import { Glass, OnBlock, useGlass } from './Glass'
import { Spinner } from './Spinner'
import { Text } from './Text'

export type ButtonVariant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link'
export type ButtonSize = 'default' | 'sm' | 'xs' | 'lg'
export type IconButtonSize = 'icon-lg' | 'icon' | 'icon-sm' | 'icon-xs'

const FOREGROUND: Record<ButtonVariant, TextColor> = {
  default: 'primaryForeground',
  destructive: 'destructiveForeground',
  outline: 'foreground',
  secondary: 'secondaryForeground',
  ghost: 'primaryText',
  link: 'link'
}

/** The colour of the glass of each variant. A variant that is not here has no fill at all. */
const TINT: Partial<Record<ButtonVariant, ColorName | null>> = {
  default: 'primary',
  destructive: 'destructive',
  outline: null,
  secondary: null
}

// The iPhone's own heights.
const SIZES: Record<ButtonSize, { height: number; padding: number; text: TextSize; icon: number }> =
  {
    lg: { height: 50, padding: space(6), text: 'base', icon: 20 },
    default: { height: 44, padding: space(5), text: 'base', icon: 18 },
    sm: { height: 34, padding: space(3.5), text: 'sm', icon: 16 },
    xs: { height: 28, padding: space(2.5), text: 'xs', icon: 14 }
  }

const ICON_SIZES: Record<IconButtonSize, { box: number; icon: number }> = {
  'icon-lg': { box: 50, icon: 24 },
  icon: { box: 40, icon: 22 },
  'icon-sm': { box: 34, icon: 18 },
  'icon-xs': { box: 28, icon: 16 }
}

const PRESSED_SCALE = 0.97
const MIN_TARGET = 44
const press = { duration: 150, easing: Easing.bezier(...easing.out) }

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** Scales the button a little while the finger is on it. Glass answers by itself, and stays `still`. */
function PressScale({
  style,
  onPress,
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
      onPress={(event) => {
        touched(event)
        onPress?.(event)
      }}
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

/**
 * Button is the iPhone's capsule. The main ones are of glass, in the colour of the app or in red. The small ones,
 * which repeat in lists, the ones on a sheet, which is glass itself, and the ones without colour on a card are painted.
 */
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
  const { height, padding, text, icon: iconSize } = SIZES[size]
  const inactive = disabled || loading
  const tint = TINT[variant]
  const onBlock = use(OnBlock)
  const isGlass =
    useGlass() &&
    height >= MIN_TARGET &&
    tint !== undefined &&
    !(onBlock && (disabled || tint === null))
  /** The main ones lose their colour while they cannot be used, and what is written on them goes with it. */
  const isOff = Boolean(disabled && (isGlass || tint))
  const color = isOff ? 'mutedForeground' : FOREGROUND[variant]
  const busy = loading && busyLabel
  const box = { minHeight: height, paddingHorizontal: variant === 'link' ? 0 : padding }
  const content = (
    <>
      <View style={[styles.content, loading && !busy && styles.hidden]}>
        {busy ? <Spinner size={20} color={color} /> : leading}
        {icon ? <Icon name={icon} size={iconSize} color={color} /> : null}
        <Text
          size={text}
          weight={size === 'xs' ? 'medium' : 'semibold'}
          color={color}
          align="center"
          style={styles.label}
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
          <Spinner size={20} color={color} />
        </View>
      ) : null}
    </>
  )
  return (
    <PressScale
      {...props}
      disabled={inactive}
      still={isGlass || variant === 'link'}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading), selected }}
      hitSlop={Math.max(0, (MIN_TARGET - height) / 2)}
      style={
        isGlass
          ? [block && styles.block, style]
          : [
              styles.base,
              styles[variant],
              box,
              block && styles.block,
              isOff ? styles.secondary : inactive && styles.inactive,
              style
            ]
      }
    >
      {isGlass ? (
        <Glass
          interactive={!inactive}
          tint={disabled ? undefined : (tint ?? undefined)}
          style={[styles.base, styles.fill, box]}
        >
          {content}
        </Glass>
      ) : (
        content
      )}
    </PressScale>
  )
}

interface IconButtonProps extends CommonProps {
  icon: IconName
  /** What the button does, for who does not see the icon. */
  label: string
  size?: IconButtonSize
  color?: ColorName
  /** A 44-point box, for the glass of a header. */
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
  color = variant === 'ghost' ? 'foreground' : FOREGROUND[variant],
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
  const onGlass = useGlass() && header
  const inactive = disabled || loading
  return (
    <PressScale
      {...props}
      disabled={inactive}
      still={onGlass}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(busy) }}
      hitSlop={Math.max(0, (MIN_TARGET - box) / 2)}
      style={[
        styles.base,
        styles[variant],
        { width: box, height: box },
        // Glass, around it, may not fade: only what is on it.
        inactive && !header && styles.inactive,
        style
      ]}
    >
      <View style={inactive && header && !busy && styles.inactive}>
        {busy ? (
          <Spinner size={iconSize} color={color} />
        ) : (
          <Icon name={icon} size={iconSize} color={color} />
        )}
      </View>
      {children}
    </PressScale>
  )
}

const useStyles = createStyles((colors) => ({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  fill: { alignSelf: 'stretch', flexGrow: 1 },
  default: { backgroundColor: colors.primary },
  destructive: { backgroundColor: colors.destructive },
  outline: { backgroundColor: greyFill(colors) },
  secondary: { backgroundColor: greyFill(colors) },
  ghost: {},
  link: {},
  block: { alignSelf: 'stretch' },
  inactive: { opacity: 0.4 },
  content: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  label: { flexShrink: 1, paddingVertical: space(1) },
  hidden: { opacity: 0 },
  spinner: { position: 'absolute' }
}))
