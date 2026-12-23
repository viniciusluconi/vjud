import { Image, type ImageStyle } from 'expo-image'
import { memo } from 'react'
import { View, type ColorValue, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'

import { useTheme, type ColorName } from '@/theme'
import { decorative } from './decorative'
import { symbols, type IconName } from './symbols'

export { decorative }
export type { IconName }

export interface IconProps {
  /** The name it has in the web. `symbols` says which one of the iPhone it is. */
  name: IconName
  size?: number
  color?: ColorName
  /** A colour that is not a theme token, such as an avatar's. */
  tint?: ColorValue
  /** How thick its lines are, as a text's. */
  weight?: TextStyle['fontWeight']
  style?: StyleProp<ViewStyle>
}

// A symbol is as large as a letter of its size. This makes it fill the box of the web's icon.
const LETTER = 0.8

/**
 * Icon draws one of the iPhone's own symbols (SF Symbols). It is decorative: whoever uses it gives the accessible
 * label.
 */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color = 'foreground',
  tint,
  weight = '500',
  style
}: IconProps) {
  const { colors } = useTheme()
  const drawing = (
    <Image
      source={`sf:${symbols[name]}`}
      tintColor={(tint ?? colors[color]) as string}
      contentFit="scale-down"
      style={[
        { width: size, height: size, fontSize: size * LETTER, fontWeight: weight },
        name !== TWICE && (style as StyleProp<ImageStyle>)
      ]}
      {...decorative}
    />
  )
  if (name !== TWICE) return drawing
  return (
    <View style={[{ flexDirection: 'row', width: size, height: size }, style]} {...decorative}>
      <View style={{ width: size * 0.3 }}>{drawing}</View>
      {drawing}
    </View>
  )
})

// The iPhone has no symbol for a delivered message: it is its check mark twice.
const TWICE = 'done-all-rounded'
