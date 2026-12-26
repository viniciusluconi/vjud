import { StyleSheet, View } from 'react-native'

import { createStyles } from '@/theme'

/** Wallpaper is the ground of a conversation, which goes under the bars: one colour, as in WhatsApp's own themes. */
export function Wallpaper() {
  const styles = useStyles()
  return <View style={styles.wallpaper} pointerEvents="none" />
}

const useStyles = createStyles((colors) => ({
  wallpaper: { ...StyleSheet.absoluteFill, backgroundColor: colors.chatWallpaper }
}))
