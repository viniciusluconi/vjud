import type { TextStyle } from 'react-native'

import { textSizes } from './values.generated'

// Inter in the weights the web uses. React Native finds a font by its PostScript name.
export const fonts = {
  normal: 'Inter-Regular',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
  italic: 'Inter-Italic',
  boldItalic: 'Inter-BoldItalic'
} as const

export type Weight = keyof typeof fonts
export type TextSize = keyof typeof textSizes | '2xs' | 'md'

// Two sizes the web writes by hand: 11px for the time inside a bubble and 15px for a phone number.
const sizes: Record<TextSize, readonly [number, number]> = {
  ...textSizes,
  '2xs': [11, 15],
  md: [15, 22]
}

/** type gives a text style by Tailwind's names: type('sm', 'medium') is `text-sm font-medium`. */
export function type(size: TextSize, weight: Weight = 'normal'): TextStyle {
  const [fontSize, lineHeight] = sizes[size]
  return { fontFamily: fonts[weight], fontSize, lineHeight }
}
