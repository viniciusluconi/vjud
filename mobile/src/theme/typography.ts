import { Platform, type TextStyle } from 'react-native'

export type Weight = 'normal' | 'medium' | 'semibold' | 'bold' | 'italic' | 'boldItalic'

/** The iPhone's own letter, San Francisco. The browser of the preview does not have it, and Inter is the closest. */
export const fonts: Record<Weight, TextStyle> = Platform.select({
  web: {
    normal: { fontFamily: 'Inter-Regular' },
    medium: { fontFamily: 'Inter-Medium' },
    semibold: { fontFamily: 'Inter-SemiBold' },
    bold: { fontFamily: 'Inter-Bold' },
    italic: { fontFamily: 'Inter-Italic' },
    boldItalic: { fontFamily: 'Inter-BoldItalic' }
  },
  default: {
    normal: { fontWeight: '400' },
    medium: { fontWeight: '500' },
    semibold: { fontWeight: '600' },
    bold: { fontWeight: '700' },
    italic: { fontStyle: 'italic' },
    boldItalic: { fontWeight: '700', fontStyle: 'italic' }
  }
})

// The iPhone's own text styles, by Tailwind's names: a size and the height of its line.
const sizes = {
  '11': [11, 13],
  '12': [12, 16],
  xs: [13, 18],
  sm: [15, 20],
  base: [17, 22],
  lg: [20, 25],
  xl: [22, 28],
  '2xl': [28, 34],
  '3xl': [34, 41]
} as const

export type TextSize = keyof typeof sizes

/** type gives a text style: type('sm', 'medium') is a second line, a little stronger. */
export function type(size: TextSize, weight: Weight = 'normal'): TextStyle {
  const [fontSize, lineHeight] = sizes[size]
  return { ...fonts[weight], fontSize, lineHeight }
}
