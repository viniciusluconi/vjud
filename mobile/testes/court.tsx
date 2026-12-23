import AsyncStorage from '@react-native-async-storage/async-storage'
import { router, Stack, type Href } from 'expo-router'
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library'
import { Text } from 'react-native'

import { EprocFilingScreen } from '@/features/viajud/filing/EprocFilingScreen'
import { EprocWaiverScreen } from '@/features/viajud/filing/EprocWaiverScreen'
import { ProjudiFilingScreen } from '@/features/viajud/filing/ProjudiFilingScreen'
import { ProjudiWaiverScreen } from '@/features/viajud/filing/ProjudiWaiverScreen'
import { ScreenFrame } from '@/navigation/ScreenFrame'
import { screens } from '@/navigation/screens'
import { useNetwork } from '@/realtime/network'
import { useToasts } from '@/ui/toast'
import { AppFrame, signInAs } from './render'
import type { Asked } from './server'

// What the tests of the orders to a court share: the reviews inside the app's own navigation, over a list.

const Screens = () => (
  <Stack
    screenOptions={{ headerShown: false }}
    screenLayout={({ route, children }) => <ScreenFrame name={route.name}>{children}</ScreenFrame>}
  >
    <Stack.Screen name="index" />
    {[
      'protocolo/projudi',
      'protocolo/eproc',
      'renuncia/projudi',
      'renuncia/eproc',
      'conferencia/[id]'
    ].map((name) => (
      <Stack.Screen key={name} name={name} options={screens[name]!.options} />
    ))}
  </Stack>
)

/** openApp shows the list, signed in and online, with nothing left from the test before. */
export async function openApp(permissions = ['viajud:read', 'viajud:file']) {
  signInAs(permissions)
  useNetwork.setState({ online: true })
  useToasts.setState({ items: [] })
  await AsyncStorage.clear()
  await drawApp()
}

/** drawApp is the app opening again, with what is kept on the phone. */
export const drawApp = () =>
  renderRouter(
    {
      _layout: Screens,
      index: () => <Text>Lista</Text>,
      'processo/[id]': () => <Text>Página do processo</Text>,
      'conferencia/[id]': () => <Text>Página do processo</Text>,
      'protocolo/projudi': ProjudiFilingScreen,
      'protocolo/eproc': EprocFilingScreen,
      'renuncia/projudi': ProjudiWaiverScreen,
      'renuncia/eproc': EprocWaiverScreen
    },
    { initialUrl: '/', wrapper: AppFrame }
  )

/** openReview opens one of the reviews from the list. */
export const openReview = (route: Href) => act(async () => router.push(route))

const CONTENT = 1800
const VIEW = 600

/** scrollReview puts the review at a point of its scroll, as a finger would. */
export async function scrollReview(y: number) {
  const review = screen.getByTestId('conferencia')
  await fireEvent(review, 'layout', { nativeEvent: { layout: { height: VIEW } } })
  await fireEvent(review, 'contentSizeChange', 350, CONTENT)
  await fireEvent.scroll(review, { nativeEvent: { contentOffset: { y } } })
}

/** pause is the moment the last button takes to be free, after anything changes. */
export const pause = () => act(async () => jest.advanceTimersByTime(1300))

/** readReview reads the review to its end, which is what frees the last button. */
export async function readReview() {
  await scrollReview(CONTENT - VIEW)
  await pause()
}

export const button = (name: string | RegExp) => screen.getByRole('button', { name })
export const press = (name: string | RegExp) => fireEvent.press(button(name))

/** confirm touches the last button of a review, once it is free. */
export async function confirm(name: string | RegExp) {
  await pause()
  await press(name)
}

/** choose picks an option of a field that opens a list; `at` tells it from others of the same name. */
export async function choose(field: string, option: string, at = 0) {
  // `press` would wait for the list to close, which only happens at the choice.
  const { onClick } = screen.getAllByRole('button', { name: field })[at]!.props
  await act(async () => void onClick({}))
  await fireEvent.press(screen.getByRole('button', { name: option }))
}

export const toasts = () => useToasts.getState().items.map(({ tone, text }) => `${tone}: ${text}`)

/** later is an answer the test gives when it wants. */
export function later<T = unknown>() {
  let answer: (value: T) => void = () => undefined
  let fail: (reason: unknown) => void = () => undefined
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve
    fail = reject
  })
  return {
    promise,
    answer: (value: T) => act(async () => answer(value)),
    fail: (reason: unknown) => act(async () => fail(reason))
  }
}

/** times says how many times something was asked. */
export const times = (asked: Asked[], what: string) =>
  asked.filter((request) => request.what === what).length
