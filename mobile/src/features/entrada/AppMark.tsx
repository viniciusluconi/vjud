import { Image, type ImageStyle } from 'expo-image'
import type { StyleProp } from 'react-native'

import { useTheme } from '@/theme'

const MARK = {
  light: require('../../../assets/images/abertura.png'),
  dark: require('../../../assets/images/abertura-escura.png')
}

/** AppMark is the drawing the app opens with. */
export function AppMark({ size, style }: { size: number; style?: StyleProp<ImageStyle> }) {
  const { scheme } = useTheme()
  return (
    <Image
      source={MARK[scheme]}
      style={[{ width: size, height: size }, style]}
      contentFit="contain"
    />
  )
}
