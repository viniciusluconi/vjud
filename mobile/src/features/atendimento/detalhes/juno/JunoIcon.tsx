import Svg, { Path } from 'react-native-svg'

import { decorative } from '@/icons/Icon'
import { useTheme } from '@/theme'

const MOON =
  'M17.5 5.5A12.5 12.5 0 1 0 26.5 18A9.5 9.5 0 0 1 17.5 5.5ZM9.5 15.5a1.25 1.25 0 0 0-1.25 1.25v2.5a1.25 1.25 0 0 0 2.5 0v-2.5a1.25 1.25 0 0 0-1.25-1.25Zm6.5 0a1.25 1.25 0 0 0-1.25 1.25v2.5a1.25 1.25 0 0 0 2.5 0v-2.5A1.25 1.25 0 0 0 16 15.5Z'
const STAR =
  'M25 1c1.1 3.8 2.2 4.9 6 6-3.8 1.1-4.9 2.2-6 6-1.1-3.8-2.2-4.9-6-6 3.8-1.1 4.9-2.2 6-6Z'

/** JunoIcon is the face of Juno, the office's AI helper. Decorative, as Icon. */
export function JunoIcon({ size = 24 }: { size?: number }) {
  const { colors } = useTheme()
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" {...decorative}>
      <Path d={MOON} fill={colors.primary} fillRule="evenodd" />
      <Path d={STAR} fill={colors.warning} />
    </Svg>
  )
}
