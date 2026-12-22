import { memo } from 'react'
import { Platform, type ColorValue, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { useTheme, type ColorName } from '@/theme'
import { icons } from './icons.generated'

export type IconName = keyof typeof icons

interface Props {
  /** The Material Symbol's name, as in the web. After using a new one, run `npm run icones`. */
  name: IconName
  size?: number
  color?: ColorName
  /** A colour that is not a theme token, such as an avatar's. */
  tint?: ColorValue
  style?: StyleProp<ViewStyle>
}

/** What keeps a drawing out of VoiceOver, which reads the text beside it. */
export const decorative = Platform.select({
  web: { 'aria-hidden': true },
  default: { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' }
} as const)

/** Icon draws a Material Symbol. It is decorative: whoever uses it gives the accessible label. */
export const Icon = memo(function Icon({
  name,
  size = 24,
  color = 'foreground',
  tint,
  style
}: Props) {
  const { colors } = useTheme()
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style} {...decorative}>
      <Path d={icons[name]} fill={tint ?? colors[color]} />
    </Svg>
  )
})
