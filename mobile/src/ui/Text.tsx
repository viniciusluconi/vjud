import { Text as NativeText, type TextProps as NativeProps, type TextStyle } from 'react-native'

import { useTheme, type ColorName } from '@/theme'
import { type, type TextSize, type Weight } from '@/theme/typography'

export interface TextProps extends NativeProps {
  size?: TextSize
  weight?: Weight
  color?: ColorName
  align?: TextStyle['textAlign']
  /** Digits of the same width, for numbers in columns. */
  tabular?: boolean
  uppercase?: boolean
  /** More air between the lines, for long texts. */
  relaxed?: boolean
}

// The text follows the iPhone's text size up to here; beyond it the rows would no longer fit.
export const MAX_FONT_SCALE = 1.5

// Tailwind's `leading-relaxed`.
const RELAXED = 1.625

/** Text writes with the app's font, in Tailwind's sizes and the theme's colours. */
export function Text({
  size = 'sm',
  weight = 'normal',
  color = 'foreground',
  align,
  tabular,
  uppercase,
  relaxed,
  style,
  ...props
}: TextProps) {
  const { colors } = useTheme()
  const base = type(size, weight)
  return (
    <NativeText
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...props}
      style={[
        base,
        { color: colors[color] },
        relaxed && { lineHeight: base.fontSize! * RELAXED },
        align && { textAlign: align },
        tabular && { fontVariant: ['tabular-nums'] },
        uppercase && { textTransform: 'uppercase', letterSpacing: 0.6 },
        style
      ]}
    />
  )
}
