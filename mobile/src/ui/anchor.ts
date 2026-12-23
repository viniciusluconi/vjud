import { findNodeHandle, type GestureResponderEvent } from 'react-native'

// The iPhone's menu comes out of the button that opened it.
const FRESH_MS = 1000
let last: { view: GestureResponderEvent['currentTarget']; at: number } | undefined

/** touched remembers what the person has just pressed. */
export const touched = (event: GestureResponderEvent) => {
  last = { view: event.currentTarget, at: Date.now() }
}

/** lastTouched is what was pressed just now. Nothing when something else happened in between. */
export const lastTouched = () =>
  last && Date.now() - last.at < FRESH_MS
    ? (findNodeHandle(last.view as never) ?? undefined)
    : undefined
