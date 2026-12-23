import Animated from 'react-native-reanimated'

import { createStyles, withAlpha } from '@/theme'
import { usePulse } from '@/ui/usePulse'

/** LoadingBar is a thin line under the header while something is being brought. */
export function LoadingBar() {
  const styles = useStyles()
  return <Animated.View style={[styles.bar, usePulse(0.4, 1, 1200)]} pointerEvents="none" />
}

const useStyles = createStyles((colors) => ({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: withAlpha(colors.primary, 0.4)
  }
}))
