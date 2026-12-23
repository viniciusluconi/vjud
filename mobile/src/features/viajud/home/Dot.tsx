import { View } from 'react-native'

import { useTheme, type ColorName } from '@/theme'

const SIZE = 10

/** Dot is the coloured mark of a series of the chart. */
export function Dot({ color }: { color: ColorName }) {
  const { colors } = useTheme()
  return (
    <View
      style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: colors[color] }}
    />
  )
}
