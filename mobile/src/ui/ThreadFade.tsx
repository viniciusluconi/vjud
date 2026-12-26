import { StyleSheet, View } from 'react-native'

import { createStyles, withAlpha } from '@/theme'
import { EdgeEffect } from '../../modules/visualizador'
import { hasGlass } from './Glass'

/** How much of the conversation the fade takes past the bar. */
const PAST = 16

/**
 * ThreadFade goes behind the pieces of a bar over a conversation, which has no ground of its own. Where the iPhone has
 * glass the messages blur as they pass under it, with a little of the wallpaper's colour at the top, as in WhatsApp;
 * elsewhere they go into that colour.
 */
export function ThreadFade({ edge }: { edge: 'top' | 'bottom' }) {
  const styles = useStyles()
  return (
    <>
      {hasGlass ? <EdgeEffect own soft edge={edge} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, styles[edge]]} pointerEvents="none" />
    </>
  )
}

const useStyles = createStyles(({ chatWallpaper }) => {
  const fade = (to: string, [far, near]: [number, number]) =>
    `linear-gradient(to ${to}, ${withAlpha(chatWallpaper, far)} 55%, ${withAlpha(chatWallpaper, near)} 80%, ${withAlpha(chatWallpaper, 0)})`
  return {
    top: { bottom: -PAST, backgroundImage: fade('bottom', hasGlass ? [0.6, 0.35] : [0.94, 0.8]) },
    bottom: { top: -PAST, backgroundImage: fade('top', hasGlass ? [0, 0] : [0.8, 0.5]) }
  }
})
