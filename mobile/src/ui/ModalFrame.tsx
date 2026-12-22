import type { ReactNode } from 'react'
import { Modal } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context'

import { createStyles } from '@/theme'
import { OverlayHost } from './overlay'
import { Toaster } from './Toaster'

interface Props {
  /** Starts closing when it turns false: the questions asked from here close too. */
  active: boolean
  /** Off the screen: iOS takes the window away and `onClosed` is called. */
  gone: boolean
  onRequestClose: () => void
  onClosed: () => void
  children: ReactNode
}

/**
 * ModalFrame is the window a sheet or a dialog opens in. The safe area is its own: the one of a tab counts the
 * tab bar, which is not here.
 */
export function ModalFrame({ active, gone, onRequestClose, onClosed, children }: Props) {
  const styles = useStyles()
  return (
    <Modal
      visible={!gone}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onRequestClose}
      onDismiss={onClosed}
    >
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <GestureHandlerRootView style={styles.fill}>
          {children}
          <OverlayHost active={active} />
          <Toaster inside />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  )
}

const useStyles = createStyles(() => ({ fill: { flex: 1 } }))
