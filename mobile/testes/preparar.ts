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

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock')
)

jest.mock('react-native-keyboard-controller', () =>
  jest.requireActual('react-native-keyboard-controller/jest')
)
