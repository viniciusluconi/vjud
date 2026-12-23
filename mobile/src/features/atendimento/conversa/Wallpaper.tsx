import { Image } from 'expo-image'
import { StyleSheet, useWindowDimensions, View } from 'react-native'

import { decorative } from '@/icons/decorative'
import { createStyles, useTheme } from '@/theme'

const DRAWING = require('../../../../assets/images/fundo-conversa.png')
// As large as scripts/gerar-imagens.js draws it, and as wide as the largest iPhone.
const TILE = { width: 440, height: 480 }
/** The lines have the text's colour, so faint that they are hardly told from what is behind them. */
const INK = { light: 0.06, dark: 0.035 }

/** Wallpaper is the drawing behind a conversation. It stays still while the messages go over it. */
export function Wallpaper() {
  const styles = useStyles()
  const { colors, scheme } = useTheme()
  const { height } = useWindowDimensions()
  return (
    <View style={styles.wallpaper} pointerEvents="none">
      {Array.from({ length: Math.ceil(height / TILE.height) }, (_, index) => (
        <Image
          key={index}
          source={DRAWING}
          tintColor={colors.foreground}
          style={[TILE, { opacity: INK[scheme] }]}
          {...decorative}
        />
      ))}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  wallpaper: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: colors.chatWallpaper
  }
}))
