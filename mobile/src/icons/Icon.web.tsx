import { memo } from 'react'
import Svg, { Path } from 'react-native-svg'

import { useTheme } from '@/theme'
import { decorative } from './decorative'
import type { IconProps } from './Icon'
import { icons } from './icons.generated'

export { decorative }

/** The browser of the preview does not have the iPhone's symbols: there Icon draws the web's. */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color = 'foreground',
  tint,
  style
}: IconProps) {
  const { colors } = useTheme()
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style} {...decorative}>
      <Path d={icons[name]} fill={tint ?? colors[color]} />
    </Svg>
  )
})
