import { useWindowDimensions } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context'
import { FormSheet } from 'react-native-screens/experimental'

import { createStyles, space, useTheme } from '@/theme'
import { hasGlass } from './Glass'
import { OverlayHost } from './overlay'
import { SheetFrame, type SheetProps } from './SheetFrame'

const TALL = [1]
/** How much of the screen a sheet as tall as its content may take. */
const MOST = 0.85

const { frame, insets } = initialWindowMetrics ?? {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 }
}
// It begins after the phone's status bar.
const metrics = { frame, insets: { ...insets, top: 0 } }

/**
 * Sheet is the iPhone's own: of glass while it does not fill the screen, it follows the finger down to close. It
 * takes the place of the web's selects and popovers.
 */
export function Sheet({ visible, onClosed, tall, locked, ...props }: SheetProps) {
  const styles = useStyles()
  const { colors } = useTheme()
  const { height } = useWindowDimensions()
  const floats = hasGlass && !tall
  return (
    <FormSheet
      isOpen={visible}
      detents={tall ? TALL : 'fitToContents'}
      nativeContainerStyle={{ backgroundColor: floats ? undefined : colors.popover }}
      preventNativeDismiss={locked}
      onDismiss={onClosed}
      // Pulled down, or touched outside: it is already gone.
      onNativeDismiss={() => {
        props.onRequestClose()
        onClosed()
      }}
    >
      {/* The safe area is its own: the one of a tab counts the tab bar, which is not here. */}
      <SafeAreaProvider
        initialMetrics={metrics}
        style={tall ? undefined : [styles.hug, { maxHeight: height * MOST }]}
      >
        <GestureHandlerRootView style={tall ? styles.fill : styles.shrink}>
          <SheetFrame
            {...props}
            tall={tall}
            locked={locked}
            bottom={tall ? Math.max(insets.bottom, space(4)) : space(5)}
          >
            {props.children}
            {/* Beside the frame, what opens over the sheet would be hidden from who does not see the screen. */}
            <OverlayHost active={visible} />
          </SheetFrame>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </FormSheet>
  )
}

const useStyles = createStyles(() => ({
  fill: { flex: 1 },
  // As tall as what is in it, and no more than the screen. The library misses the first height, taken before the sheet
  // has its width, and only hears of one that changes. This margin is a part of the width, so there is always another.
  hug: { flex: 0, marginBottom: '0.3%' },
  shrink: { flexShrink: 1 }
}))
