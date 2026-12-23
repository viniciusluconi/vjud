import { useState, type ReactNode } from 'react'
import { Modal } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context'

import { createStyles } from '@/theme'
import { OverlayHost } from './overlay'
import { Toaster } from './Toaster'

interface Props {
  /** Starts closing when it turns false: the questions asked from here close too. */
  active: boolean
  onRequestClose: () => void
  /** Called once iOS has taken the window away. */
  onClosed: () => void
  /** What is in it calls `onGone` when it has left the screen. */
  children: (onGone: () => void) => ReactNode
}

/**
 * ModalFrame is the window a sheet or a dialog opens in. The safe area is its own: the one of a tab counts the
 * tab bar, which is not here.
 */
export function ModalFrame({ active, onRequestClose, onClosed, children }: Props) {
  const styles = useStyles()
  const [gone, setGone] = useState(false)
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
          {children(() => setGone(true))}
          <OverlayHost active={active} />
          <Toaster inside />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  )
}

const useStyles = createStyles(() => ({ fill: { flex: 1 } }))
