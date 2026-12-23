import { requireNativeModule, requireNativeView } from 'expo'
import type { Ref } from 'react'
import type { ColorValue, NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native'

import type { EmailPageProps, PdfReaderProps, PdfReaderRef, QuickLookProps, Sound } from './types'

export type { PdfFailure, PdfReaderRef, Sound } from './types'

// The app's own native code, in ios/. `index.web.tsx` stands for it in the browser preview.
const MODULE = 'Visualizador'

interface NativePdfProps {
  ref?: Ref<PdfReaderRef>
  file: string
  surface: ColorValue
  style?: StyleProp<ViewStyle>
  onLoad: (event: NativeSyntheticEvent<{ pages: number }>) => void
  onFail: (event: NativeSyntheticEvent<{ reason: 'locked' | 'damaged' }>) => void
  onPage: (event: NativeSyntheticEvent<{ page: number }>) => void
}

const NativePdf = requireNativeView<NativePdfProps>(MODULE, 'PdfReader')
const NativeQuickLook = requireNativeView<QuickLookProps>(MODULE, 'QuickLookView')
const NativeEmail = requireNativeView<{
  html: string
  style?: StyleProp<ViewStyle>
  onHeight: (event: NativeSyntheticEvent<{ height: number }>) => void
  onLink: (event: NativeSyntheticEvent<{ address: string }>) => void
}>(MODULE, 'EmailPage')

/** PdfReader shows a PDF that is already on the phone. */
export const PdfReader = ({ onLoad, onFail, onPage, ...props }: PdfReaderProps) => (
  <NativePdf
    {...props}
    onLoad={({ nativeEvent }) => onLoad(nativeEvent.pages)}
    onFail={({ nativeEvent }) => onFail(nativeEvent.reason)}
    onPage={({ nativeEvent }) => onPage(nativeEvent.page)}
  />
)

/** QuickLook shows any other file that the iPhone knows how to open, also when it asks for a password. */
export const QuickLook = (props: QuickLookProps) => <NativeQuickLook {...props} />

/** EmailPage draws the page of an e-mail and tells how tall it is and which link was touched. */
export const EmailPage = ({ onHeight, onLink, ...props }: EmailPageProps) => (
  <NativeEmail
    {...props}
    onHeight={({ nativeEvent }) => onHeight(nativeEvent.height)}
    onLink={({ nativeEvent }) => onLink(nativeEvent.address)}
  />
)

interface NativeFunctions {
  saveToPhotos: (file: string, isVideo: boolean) => Promise<boolean>
  countPages: (file: string) => Promise<number>
  readSound: (file: string, bars: number) => Promise<Sound>
}

const native = () => requireNativeModule<NativeFunctions>(MODULE)

/** saveToPhotos puts a file of the phone in its photo library. False when the person did not allow it. */
export const saveToPhotos = (file: string, isVideo: boolean) => native().saveToPhotos(file, isVideo)

/** countPages tells how many pages a PDF of the phone has: none when it cannot be read or has a password. */
export const countPages = (file: string) => native().countPages(file)

/** readSound decodes an audio file of the phone, to draw it in so many bars. It fails with what iOS does not play. */
export const readSound = (file: string, bars: number) => native().readSound(file, bars)
