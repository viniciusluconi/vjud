import { Platform, type TextStyle } from 'react-native'

import { textSizes } from './values.generated'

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
export type TextSize = keyof typeof textSizes | '11' | '13' | '15' | '17' | '22' | '34'

// Beside Tailwind's sizes, the ones of the iPhone: 11 for the time in a bubble, 13 for a footnote or a chip, 15 for a
// second line, 17 for a row and for the title of a bar, 22 for a name on its page, 34 for the title of a tab.
const sizes: Record<TextSize, readonly [number, number]> = {
  ...textSizes,
  '11': [11, 16],
  '13': [13, 19.5],
  '15': [15, 20],
  '17': [17, 22],
  '22': [22, 28],
  '34': [34, 41]
}

/** type gives a text style by Tailwind's names: type('sm', 'medium') is `text-sm font-medium`. */
export function type(size: TextSize, weight: Weight = 'normal'): TextStyle {
  const [fontSize, lineHeight] = sizes[size]
  return { ...fonts[weight], fontSize, lineHeight }
}
