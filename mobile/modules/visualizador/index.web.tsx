import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { View } from 'react-native'

import type {
  ContextMenuProps,
  EdgeEffectProps,
  EmailPageProps,
  PdfReaderProps,
  PhotoFile,
  QuickLookProps,
  RecentPhoto,
  Sound
} from './types'

export type { MenuEntry, PdfFailure, PdfReaderRef, RecentPhoto, Sound } from './types'

// The browser version only serves the preview used while developing.

const fill: CSSProperties = { border: 0, width: '100%', height: '100%' }

/** Nothing goes behind the bars here. */
const between = (covered?: PdfReaderProps['covered']) => ({
  paddingTop: covered?.top,
  paddingBottom: covered?.bottom
})

export function PdfReader({ file, surface, covered, style, onLoad, onPage }: PdfReaderProps) {
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    onLoad(12)
    onPage(1)
  }, [onLoad, onPage])
  return (
    <View style={[{ backgroundColor: surface }, between(covered), style]}>
      <object data={file} type="application/pdf" style={fill} />
    </View>
  )
}

export function QuickLook({ file, covered, style, onFail }: QuickLookProps) {
  // A browser only shows pictures by itself.
  const known = /\.(?:png|jpe?g|gif|webp)$/i.test(file)
  useEffect(() => {
    if (!known) onFail()
  }, [known, onFail])
  return (
    <View style={[between(covered), style]}>
      <iframe src={file} style={{ ...fill, objectFit: 'contain' }} />
    </View>
  )
}

export function EmailPage({ html, style, onHeight, onLink }: EmailPageProps) {
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null)
  return (
    <View style={style}>
      <iframe
        ref={setFrame}
        // The page's own scripts do not run here either.
        sandbox="allow-same-origin"
        srcDoc={html}
        style={fill}
        onLoad={() => {
          const page = frame?.contentDocument
          if (!page) return
          const measure = () => onHeight(Math.ceil(page.body.getBoundingClientRect().height))
          new ResizeObserver(measure).observe(page.body)
          measure()
          page.addEventListener('click', (event) => {
            const link = (event.target as Element).closest('a')
            event.preventDefault()
            if (link) onLink(link.href)
          })
        }}
      />
    </View>
  )
}

export const showEmoji = async () => true
export const hideEmoji = async () => undefined
export const onLetters = () => () => undefined

export const saveToPhotos = async () => true

export const countPages = async () => 0

export const recentPhotos = async (): Promise<RecentPhoto[]> => []
export const photoFile = async (): Promise<PhotoFile> => {
  throw new Error('There are no photos in the browser')
}

export const readSound = async (_file: string, bars: number): Promise<Sound> => ({
  seconds: 0,
  levels: Array.from({ length: bars }, (_, bar) => 0.3 + 0.7 * Math.abs(Math.sin(bar)))
})

export const hasNativeViews = false
export const hasMenus = false
export const openMenu = async () => undefined
export const closeMenu = async () => undefined
export const whenMenusLeave = async () => undefined
export const ask = async () => false
export const takeQuestionBack = async () => undefined
export const Segments = () => null
export const ContextMenu = ({ style, children }: ContextMenuProps) => (
  <View style={style}>{children}</View>
)

/** Close to what the iPhone draws: a blur that ends little by little. */
export const EdgeEffect = ({ edge = 'top', style }: EdgeEffectProps) => {
  const mask = `linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'}, black 60%, transparent)`
  return (
    <View style={style} pointerEvents="none">
      <div
        style={{
          position: 'absolute',
          inset: edge === 'top' ? '0 0 -12px' : '-12px 0 0',
          backdropFilter: 'blur(12px)',
          maskImage: mask
        }}
      />
    </View>
  )
}
