import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { View } from 'react-native'

import type { EmailPageProps, PdfReaderProps, QuickLookProps, Sound } from './types'

export type { PdfFailure, PdfReaderRef, Sound } from './types'

// The browser version only serves the preview used while developing.

const fill: CSSProperties = { border: 0, width: '100%', height: '100%' }

export function PdfReader({ file, surface, style, onLoad, onPage }: PdfReaderProps) {
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    onLoad(12)
    onPage(1)
  }, [onLoad, onPage])
  return (
    <View style={[{ backgroundColor: surface }, style]}>
      <object data={file} type="application/pdf" style={fill} />
    </View>
  )
}

export function QuickLook({ file, style, onFail }: QuickLookProps) {
  // A browser only shows pictures by itself.
  const known = /\.(?:png|jpe?g|gif|webp)$/i.test(file)
  useEffect(() => {
    if (!known) onFail()
  }, [known, onFail])
  return (
    <View style={style}>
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

export const saveToPhotos = async () => true

export const countPages = async () => 0

export const readSound = async (_file: string, bars: number): Promise<Sound> => ({
  seconds: 0,
  levels: Array.from({ length: bars }, (_, bar) => 0.3 + 0.7 * Math.abs(Math.sin(bar)))
})
