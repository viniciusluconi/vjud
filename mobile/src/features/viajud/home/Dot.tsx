import { View } from 'react-native'

import { useTheme, type ColorName } from '@/theme'

/** Dot is the coloured mark of a line or of a series of the chart. */
export function Dot({ color, size = 10 }: { color: ColorName; size?: number }) {
  const { colors } = useTheme()
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors[color] }}
    />
  )
}
