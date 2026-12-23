import { act, screen } from '@testing-library/react-native'
import { View } from 'react-native'

import { renderUi } from '../../../../testes/render'
import { flash, FlashLight } from './ThreadRow'

jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(), setAudioModeAsync: jest.fn() }))

const row = () => screen.getByTestId('linha')
/** The list draws a row that comes to the screen. */
const draw = () =>
  renderUi(
    <View testID="linha">
      <FlashLight uuid="m1" />
    </View>
  )
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms))

beforeEach(() => {
  jest.useFakeTimers()
})
afterEach(() => {
  jest.useRealTimers()
})

describe('the light of a message that was looked for', () => {
  test('goes out by itself, and shines again when it is looked for again', async () => {
    await draw()
    expect(row()).toBeEmptyElement()
    await act(() => flash('m1', 'found'))
    expect(row()).not.toBeEmptyElement()
    await wait(3000)
    expect(row()).toBeEmptyElement()
    await act(() => flash('m1', 'quoted'))
    expect(row()).not.toBeEmptyElement()
  })

  test('does not shine again when its row leaves the screen and comes back', async () => {
    await act(() => flash('m1', 'found'))
    await draw()
    expect(row()).not.toBeEmptyElement()
    await wait(1000)
    await screen.unmount()
    await wait(2000)
    await draw()
    expect(row()).toBeEmptyElement()
  })

  test('waits for a row that is still far, and lasts the same', async () => {
    await act(() => flash('m1', 'found'))
    await wait(4000)
    await draw()
    expect(row()).not.toBeEmptyElement()
    await wait(3000)
    expect(row()).toBeEmptyElement()
  })

  test('one that goes out does not take the light of the next one', async () => {
    await draw()
    await act(() => flash('m1', 'found'))
    await wait(2000)
    await act(() => flash('m1', 'found'))
    await wait(1000)
    expect(row()).not.toBeEmptyElement()
    await wait(2000)
    expect(row()).toBeEmptyElement()
  })
})
