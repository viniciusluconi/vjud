import { requireNativeModule, requireNativeView, requireOptionalNativeModule } from 'expo'
import type { ReactNode, Ref } from 'react'
import type { ColorValue, NativeSyntheticEvent, StyleProp, ViewStyle } from 'react-native'

import type {
  ContextMenuProps,
  EdgeEffectProps,
  EmailPageProps,
  MenuEntry,
  PdfReaderProps,
  PdfReaderRef,
  QuestionText,
  QuickLookProps,
  SegmentsProps,
  Sound
} from './types'

export type { MenuEntry, PdfFailure, PdfReaderRef, Sound } from './types'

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

interface ChooseEvent {
  onChoose: (event: NativeSyntheticEvent<{ index: number }>) => void
}
const NativeContextMenu = requireNativeView<
  Omit<ContextMenuProps, 'onChoose'> & ChooseEvent & { children: ReactNode }
>(MODULE, 'ContextMenu')
const NativeSegments = requireNativeView<Omit<SegmentsProps, 'onChoose'> & ChooseEvent>(
  MODULE,
  'Segments'
)
const NativeEdgeEffect = requireNativeView<EdgeEffectProps>(MODULE, 'EdgeEffect')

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

/** ContextMenu opens the iPhone's menu when what is in it is held. */
export const ContextMenu = ({ onChoose, ...props }: ContextMenuProps) => (
  <NativeContextMenu {...props} onChoose={({ nativeEvent }) => onChoose(nativeEvent.index)} />
)

/** Segments is the iPhone's segmented control. */
export const Segments = ({ onChoose, ...props }: SegmentsProps) => (
  <NativeSegments {...props} onChoose={({ nativeEvent }) => onChoose(nativeEvent.index)} />
)

/** EdgeEffect goes behind the buttons of a bar: from iOS 26 on, the list blurs and fades as it goes under it. */
export const EdgeEffect = (props: EdgeEffectProps) => (
  <NativeEdgeEffect {...props} style={[{ pointerEvents: 'none' }, props.style]} />
)

interface NativeFunctions {
  hasMenus: boolean
  openMenu: (tag: number, title: string, entries: MenuEntry[]) => Promise<number | null>
  ask: (text: QuestionText, tint: ColorValue) => Promise<boolean>
  takeQuestionBack: () => Promise<void>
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

/** Whether the views above exist: not in the browser, nor in the tests. */
export const hasNativeViews = Boolean(requireOptionalNativeModule(MODULE))

/** hasMenus tells whether the app can open the iPhone's menu by itself: since iOS 17.4. */
export const hasMenus = Boolean(requireOptionalNativeModule<NativeFunctions>(MODULE)?.hasMenus)

/** openMenu opens the iPhone's menu out of a view, and gives the place of what was chosen, if anything was. */
export const openMenu = (tag: number, title: string, entries: MenuEntry[]) =>
  native().openMenu(tag, title, entries)

/** ask shows the iPhone's own alert, and tells whether the person went ahead. */
export const ask = (text: QuestionText, tint: ColorValue) => native().ask(text, tint)

/** takeQuestionBack closes it without an answer. */
export const takeQuestionBack = () => native().takeQuestionBack()
