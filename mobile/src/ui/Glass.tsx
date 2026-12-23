import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import { createContext, use } from 'react'
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'

import { createStyles, useTheme, withAlpha, type ColorName } from '@/theme'
import { shadows } from '@/theme/effects'

/** Whether this iPhone draws Liquid Glass, which came with iOS 26. */
export const hasGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable()

/** Whether something already is on glass, such as in a sheet. There is never a glass over another. */
export const OnGlass = createContext(false)

/** Whether it is on a block of a page. There a button without a colour of its own is painted, as in the iPhone's Settings. */
export const OnBlock = createContext(false)

/** useGlass tells whether what floats here is drawn as glass. */
export const useGlass = () => !use(OnGlass) && hasGlass

export interface GlassProps extends ViewProps {
  /** Gives a colour to the glass, for the main action of a screen. */
  tint?: ColorName
  /** Answers to the finger, as a button of iOS does. */
  interactive?: boolean
  style?: StyleProp<ViewStyle>
}

/**
 * Glass is what floats over the content: bars, buttons and notices. It is a pill, unless told another radius. Neither
 * it nor what it is in may fade: it moves, or its content fades. An older iPhone gets a fill with a thin line.
 */
export function Glass({ tint, interactive, style, ...props }: GlassProps) {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  if (!hasGlass) {
    return (
      <View
        {...props}
        style={[
          styles.shape,
          styles.painted,
          tint && { backgroundColor: colors[tint], borderWidth: 0 },
          style
        ]}
      />
    )
  }
  return (
    <GlassView
      {...props}
      isInteractive={interactive}
      tintColor={tint && colors[tint]}
      // The app has a theme of its own, which may not be the phone's.
      colorScheme={scheme}
      style={[styles.shape, style]}
    />
  )
}

const useStyles = createStyles((colors) => ({
  shape: { borderRadius: 999, borderCurve: 'continuous' },
  painted: {
    backgroundColor: colors.popover,
    borderWidth: 0.5,
    borderColor: withAlpha(colors.foreground, 0.1),
    boxShadow: shadows.menu
  }
}))
