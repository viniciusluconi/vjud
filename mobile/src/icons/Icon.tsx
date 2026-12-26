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
  /** The name it has in the web. The panel's `whatsapp-names.json` says which drawing of WhatsApp's it is here. */
  name: IconName
  size?: number
  color?: ColorName
  /** A colour that is not a theme token, such as an avatar's. */
  tint?: ColorValue
  style?: StyleProp<ViewStyle>
}

interface Drawing {
  box?: string
  paths: readonly (readonly [path: string, rule?: 'evenodd'])[]
}

/** Icon draws one of the app's icons, WhatsApp's own. It is decorative: whoever uses it gives the accessible label. */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color = 'foreground',
  tint,
  style
}: IconProps) {
  const { colors } = useTheme()
  const { box = '0 0 24 24', paths }: Drawing = icons[name]
  return (
    <Svg width={size} height={size} viewBox={box} style={style} {...decorative}>
      {paths.map(([path, rule]) => (
        <Path key={path} d={path} fill={tint ?? colors[color]} fillRule={rule} />
      ))}
    </Svg>
  )
})
