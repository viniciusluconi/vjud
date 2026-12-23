import type { ReactNode } from 'react'
import { setUpTests } from 'react-native-reanimated'
import 'react-native-gesture-handler/jestSetup'

setUpTests()

// What the iPhone does by itself and the tests need to see happen.

// Gestures look for the animations' native half, which does not exist here.
jest.mock(
  'react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings',
  () => ({
    installUIRuntimeBindings: () => undefined
  })
)

// A modal tells when it has left the screen; the version that comes with React Native for tests does not.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const { createElement, Fragment, useEffect, useRef } = jest.requireActual('react')
  const Modal = ({
    visible = true,
    onDismiss,
    children
  }: {
    visible?: boolean
    onDismiss?: () => void
    children?: ReactNode
  }) => {
    const shown = useRef(false)
    useEffect(() => {
      if (shown.current && !visible) onDismiss?.()
      shown.current = visible
    }, [visible, onDismiss])
    return visible ? createElement(Fragment, null, children) : null
  }
  return { __esModule: true, default: Modal }
})

// So does the iPhone's sheet, which would also draw what is in it while closed.
jest.mock('react-native-screens/experimental', () => {
  const { createElement, Fragment, useEffect, useRef } = jest.requireActual('react')
  const FormSheet = ({
    isOpen,
    onDismiss,
    children
  }: {
    isOpen: boolean
    onDismiss?: () => void
    children?: ReactNode
  }) => {
    const shown = useRef(false)
    useEffect(() => {
      if (shown.current && !isOpen) onDismiss?.()
      shown.current = isOpen
    }, [isOpen, onDismiss])
    return isOpen ? createElement(Fragment, null, children) : null
  }
  return { FormSheet }
})

// The phone's measures, which sheets and dialogs start from.
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  initialWindowMetrics: {
    frame: { x: 0, y: 0, width: 402, height: 874 },
    insets: { top: 62, left: 0, right: 0, bottom: 34 }
  }
}))

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
)

jest.mock('react-native-keyboard-controller', () =>
  jest.requireActual('react-native-keyboard-controller/jest')
)
