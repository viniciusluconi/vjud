import { createContext, use } from 'react'
import type { SharedValue } from 'react-native-reanimated'

interface AreaValue {
  /** What the header covers, from the top of the screen. */
  top: number
  /** What covers the end of the screen: a bar of its own, the tabs' or the phone's. */
  bottom: number
  /** The height of that bar of its own, which goes up with the keyboard. */
  footer?: number
  /** How far the content went up. The large title goes with it. */
  scrollY?: SharedValue<number>
  /** Tells the header that a list came or left. */
  onList?: () => void
}

/** Inside a list nothing covers its content: the list itself leaves the room. */
export const NOTHING: AreaValue = { top: 0, bottom: 0 }

/** What the bars of a screen cover. The content begins after them, and goes behind when it scrolls. */
export const Area = createContext<AreaValue>(NOTHING)

export const useArea = () => use(Area)

/** Changes when the screen draws another list: the effect behind its bars must find it. */
export const Lists = createContext(0)
