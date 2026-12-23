import type { Ref } from 'react'
import type { ColorValue, StyleProp, ViewStyle } from 'react-native'

/** Why a PDF was not opened: it has a password, or it is not a whole PDF. */
export type PdfFailure = 'locked' | 'damaged'

export interface PdfReaderRef {
  /** Counted from 1. */
  goTo: (page: number) => Promise<void>
  /** Opens the iPhone's own search over the keyboard. */
  find: () => Promise<void>
}

export interface PdfReaderProps {
  ref?: Ref<PdfReaderRef>
  /** A file of the phone. */
  file: string
  /** Behind the pages. */
  surface: ColorValue
  style?: StyleProp<ViewStyle>
  onLoad: (pages: number) => void
  onFail: (reason: PdfFailure) => void
  onPage: (page: number) => void
}

export interface QuickLookProps {
  file: string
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
