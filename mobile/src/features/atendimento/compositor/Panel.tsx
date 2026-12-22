import type { ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useKeyboardState } from 'react-native-keyboard-controller'

import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { Text } from '@/ui/Text'

const MAX_HEIGHT = 352

/** Panel opens over what it is in, such as the list of quick replies over the field. */
export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles()
  const { height } = useWindowDimensions()
  const keyboard = useKeyboardState(({ isVisible, height: covered }) => (isVisible ? covered : 0))
  // No more than half of what the keyboard leaves of the screen.
  const maxHeight = Math.min(MAX_HEIGHT, (height - keyboard) / 2)
  return (
    <View style={[styles.panel, { maxHeight }]}>
      {title ? (
        <Text size="13" weight="medium" color="mutedForeground" style={styles.title}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  panel: {
    position: 'absolute',
    zIndex: 1,
    left: space(2),
    right: space(2),
    bottom: '100%',
    marginBottom: space(1),
    overflow: 'hidden',
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.popover,
    boxShadow: shadows.menu
  },
  title: { paddingHorizontal: space(4), paddingTop: space(2.5), paddingBottom: space(1) }
}))
