import { memo } from 'react'
import type { ColorValue, StyleProp, ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { useTheme, type ColorName } from '@/theme'
import { decorative } from './decorative'
import { drawings, icons } from './icons.generated'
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

/** One of scripts/desenhos.js: painted, drawn with a round pen, or both. */
interface Drawing {
  box: number
  fill?: string
  line?: string
  width?: number
}

const isDrawn = (name: IconName): name is keyof typeof drawings => name in drawings

/** Icon draws one of the app's icons, close to WhatsApp's. It is decorative: whoever uses it gives the accessible label. */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color = 'foreground',
  tint,
  style
}: IconProps) {
  const { colors } = useTheme()
  const paint = tint ?? colors[color]
  if (isDrawn(name)) {
    const { box, fill, line, width }: Drawing = drawings[name]
    return (
      <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`} style={style} {...decorative}>
        {fill ? <Path d={fill} fill={paint} fillRule="evenodd" /> : null}
        {line ? (
          <Path
            d={line}
            fill="none"
            stroke={paint}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </Svg>
    )
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" style={style} {...decorative}>
      <Path d={icons[name]} fill={paint} />
    </Svg>
  )
})
