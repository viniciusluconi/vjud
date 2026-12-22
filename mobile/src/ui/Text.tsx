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
}

// The text follows the iPhone's text size up to here; beyond it the rows would no longer fit.
export const MAX_FONT_SCALE = 1.5

/** Text writes with the app's font, in Tailwind's sizes and the theme's colours. */
export function Text({
  size = 'sm',
  weight = 'normal',
  color = 'foreground',
  align,
  tabular,
  uppercase,
  style,
  ...props
}: TextProps) {
  const { colors } = useTheme()
  return (
    <NativeText
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...props}
      style={[
        type(size, weight),
        { color: colors[color] },
        align && { textAlign: align },
        tabular && { fontVariant: ['tabular-nums'] },
        uppercase && { textTransform: 'uppercase', letterSpacing: 0.6 },
        style
      ]}
    />
  )
}
