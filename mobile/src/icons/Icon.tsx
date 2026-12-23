import { memo } from 'react'
import type { ColorValue, StyleProp, ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { useTheme, type ColorName } from '@/theme'
import { decorative } from './decorative'
import { icons } from './icons.generated'
import type { IconName } from './symbols'

export { decorative }
export type { IconName }

export interface IconProps {
  /** The name it has in the web. `scripts/icones.json` says which drawing it is here. */
  name: IconName
  size?: number
  color?: ColorName
  /** A colour that is not a theme token, such as an avatar's. */
  tint?: ColorValue
  style?: StyleProp<ViewStyle>
}

/** Icon draws one of the app's icons, close to WhatsApp's. It is decorative: whoever uses it gives the accessible label. */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color = 'foreground',
  tint,
  style
}: IconProps) {
  const { colors } = useTheme()
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" style={style} {...decorative}>
      <Path d={icons[name]} fill={tint ?? colors[color]} />
    </Svg>
  )
})
