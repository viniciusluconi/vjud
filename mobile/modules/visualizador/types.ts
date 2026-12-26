import type { ReactNode, Ref } from 'react'
import type { ColorValue, StyleProp, ViewStyle } from 'react-native'

/** Why a PDF was not opened: it has a password, or it is not a whole PDF. */
export type PdfFailure = 'locked' | 'damaged'

export interface PdfReaderRef {
  /** Counted from 1. */
  goTo: (page: number) => Promise<void>
  /** Opens the iPhone's own search over the keyboard. */
  find: () => Promise<void>
}

/** What floats over the ends of a file: it begins after that, and goes behind it as it scrolls. */
interface Covered {
  top: number
  bottom: number
}

export interface PdfReaderProps {
  ref?: Ref<PdfReaderRef>
  /** A file of the phone. */
  file: string
  /** Behind the pages. */
  surface: ColorValue
  covered?: Covered
  style?: StyleProp<ViewStyle>
  onLoad: (pages: number) => void
  onFail: (reason: PdfFailure) => void
  onPage: (page: number) => void
}

export interface QuickLookProps {
  file: string
  covered?: Covered
  style?: StyleProp<ViewStyle>
  /** The iPhone does not know this kind of file. */
  onFail: () => void
}

export interface EmailPageProps {
  /** A whole document. */
  html: string
  style?: StyleProp<ViewStyle>
  onHeight: (height: number) => void
  onLink: (address: string) => void
}

export interface Sound {
  seconds: number
  /** The height of each bar, from 0 to 1, where 1 is the loudest. */
  levels: number[]
}

/** A photo or a video of the phone. */
export interface RecentPhoto {
  id: string
  isVideo: boolean
  /** How long a video is. */
  seconds: number
}

/** The copy of one, ready to be sent. */
export interface PhotoFile {
  uri: string
  /** As the phone calls it, without what comes after the dot. */
  name: string
  size: number
  width: number
  height: number
}

export interface MenuEntry {
  label: string
  /** One of the iPhone's own symbols. */
  symbol?: string
  /** Under the label. */
  hint?: string
  isDestructive?: boolean
  isDisabled?: boolean
  isChecked?: boolean
  /** Neighbours of another group come after a line. */
  group: number
  /** The name of its group, over the first of it. */
  heading?: string
}

export interface QuestionText {
  title: string
  message?: string
  /** The button that goes ahead. */
  action: string
  cancel: string
  isDestructive?: boolean
}

export interface ContextMenuProps {
  entries: MenuEntry[]
  /** Behind the row while it is lifted. */
  surface?: ColorValue
  radius?: number
  style?: StyleProp<ViewStyle>
  children: ReactNode
  /** Gets the label of the entry. The entries may have changed while the menu was open. */
  onChoose: (label: string) => void
}

export interface EdgeEffectProps {
  edge?: 'top' | 'bottom'
  /** Without the line that iOS 27 puts at the end of the bar. */
  soft?: boolean
  /** For a list that goes upwards, such as a conversation: the effect does not follow it, and is always there. */
  own?: boolean
  /** Another number says that the screen draws another list now. */
  list?: number
  style?: StyleProp<ViewStyle>
}

export interface SegmentsProps {
  labels: string[]
  selected: number
  style?: StyleProp<ViewStyle>
  onChoose: (index: number) => void
}
