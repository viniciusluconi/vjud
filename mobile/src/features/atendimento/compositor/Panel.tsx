import type { ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useKeyboardState } from 'react-native-keyboard-controller'

import { createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { Floating } from './Floating'

const MAX_HEIGHT = 352
const RADIUS = 26

/** Panel opens over what it is in, such as the list of quick replies over the field. */
export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles()
  const { height } = useWindowDimensions()
  const keyboard = useKeyboardState(({ isVisible, height: covered }) => (isVisible ? covered : 0))
  // No more than half of what the keyboard leaves of the screen.
  const maxHeight = Math.min(MAX_HEIGHT, (height - keyboard) / 2)
  return (
    <Floating style={[styles.panel, { maxHeight }]}>
      {/* The glass itself is not clipped, or it would lose its edge. */}
      <View style={styles.content}>
        {title ? (
          <Text size="xs" weight="semibold" color="mutedForeground" style={styles.title}>
            {title}
          </Text>
        ) : null}
        {children}
      </View>
    </Floating>
  )
}

const useStyles = createStyles(() => ({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    marginBottom: space(2),
    borderRadius: RADIUS
  },
  content: { flexShrink: 1, overflow: 'hidden', borderRadius: RADIUS, borderCurve: 'continuous' },
  title: { paddingHorizontal: space(4), paddingTop: space(3.5), paddingBottom: space(1) }
}))
