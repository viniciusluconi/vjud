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
export type TextSize = keyof typeof textSizes | '11' | '13' | '15' | '22'

// The sizes the web writes by hand (`text-[13px]`), beside Tailwind's: 11 for the time in a bubble, 13 for
// menu rows and chips, 15 for a phone number or a case number as a title, 22 for large titles.
const sizes: Record<TextSize, readonly [number, number]> = {
  ...textSizes,
  '11': [11, 16],
  '13': [13, 19.5],
  '15': [15, 20],
  '22': [22, 28]
}

/** type gives a text style by Tailwind's names: type('sm', 'medium') is `text-sm font-medium`. */
export function type(size: TextSize, weight: Weight = 'normal'): TextStyle {
  const [fontSize, lineHeight] = sizes[size]
  return { fontFamily: fonts[weight], fontSize, lineHeight }
}
