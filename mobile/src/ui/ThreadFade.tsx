import { StyleSheet, View } from 'react-native'

import { createStyles, withAlpha } from '@/theme'
import { EdgeEffect } from '../../modules/visualizador'
import { hasGlass } from './Glass'

/** How much of the conversation the fade takes past the bar. */
const PAST = 16

/**
 * ThreadFade goes behind the pieces of a bar over a conversation, which has no ground of its own: the messages go into
 * the colour of the wallpaper as they pass under it, and where the iPhone has glass they also blur.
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
  /** The name of who one talks with has nothing else behind it. */
  const fade = (to: string, [far, near]: [number, number]) =>
    `linear-gradient(to ${to}, ${withAlpha(chatWallpaper, far)} 55%, ${withAlpha(chatWallpaper, near)} 80%, ${withAlpha(chatWallpaper, 0)})`
  return {
    top: { bottom: -PAST, backgroundImage: fade('bottom', [0.94, 0.8]) },
    bottom: { top: -PAST, backgroundImage: fade('top', [0.8, 0.5]) }
  }
})
