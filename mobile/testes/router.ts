// Stands in for Expo Router in the tests of one screen:
//
//   jest.mock('expo-router', () => jest.requireActual('../../../../testes/router'))

import { useEffect, useSyncExternalStore, type EffectCallback } from 'react'

export const router = {
  push: jest.fn(),
  replace: jest.fn(),
  navigate: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  dismissAll: jest.fn(),
  dismiss: jest.fn(),
  setParams: jest.fn(),
  canGoBack: () => true
}

let params: Record<string, string> = {}
let focused = true
const watching = new Set<() => void>()
const watchFocus = (tell: () => void) => {
  watching.add(tell)
  return () => watching.delete(tell)
}

/** The screens under the one being tested, for what looks at them. */
export const stack: { name: string }[] = []

/** cover puts another screen over the one being tested, or takes it away. */
export function cover(covered: boolean) {
  focused = !covered
  watching.forEach((tell) => tell())
}

/** openWith says with which parameters the screen was opened, and forgets where the last test went. */
export function openWith(value: Record<string, string> = {}) {
  params = value
  focused = true
  stack.length = 0
  jest.clearAllMocks()
}

/** What the screen asks before being closed, while it asks something. */
export let guard: ((options: { repeat: () => void }) => void) | null = null

export const useRouter = () => router
export const useLocalSearchParams = () => params
export const useIsFocused = () => useSyncExternalStore(watchFocus, () => focused)
export const useNavigation = () => ({ getState: () => ({ routes: stack }) })
export const useScrollToTop = () => undefined
export const useFocusEffect = (effect: EffectCallback) => useEffect(effect, [effect])
export function usePreventRemove(prevent: boolean, callback: typeof guard) {
  guard = prevent ? callback : null
  return () => {
    guard = null
  }
}

/** What a screen asks of the navigator, such as the colour of the status bar, has nothing to show here. */
export const Stack = { Screen: () => null }
