import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg'

import { useTheme } from '@/theme'

const GAP = 16

/** Wallpaper is the faint grid of dots behind a conversation. */
export function Wallpaper() {
  const { colors } = useTheme()
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.chatWallpaper }]}
      pointerEvents="none"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="dots" width={GAP} height={GAP} patternUnits="userSpaceOnUse">
            <Circle cx={GAP / 2} cy={GAP / 2} r={1} fill={colors.foreground} fillOpacity={0.05} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#dots)" />
      </Svg>
    </View>
  )
}
