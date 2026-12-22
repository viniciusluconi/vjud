import { useState } from 'react'
import { useWindowDimensions } from 'react-native'

import { openLink } from '@/navigation/links'
import { EmailPage } from '../../modules/visualizador'
import { cleanEmail, emailDocument, touchedPicture } from './email'
import { openPictures } from './pictures'
import { MAX_FONT_SCALE } from './Text'

interface Props {
  html: string
}

/**
 * EmailBody shows an e-mail as it was written, in an isolated page: no scripts, no session, no address of the
 * server. Links open outside, and pictures in the viewer.
 */
export function EmailBody({ html }: Props) {
  const { fontScale } = useWindowDimensions()
  const [height, setHeight] = useState(1)
  const shown = useSame(html)

  const open = (address: string) => {
    const picture = touchedPicture(address)
    if (picture === undefined) void openLink(address)
    else openPictures(cleanEmail(shown).pictures, picture)
  }

  return (
    <EmailPage
      html={emailDocument(shown, Math.min(fontScale, MAX_FONT_SCALE))}
      style={{ height }}
      onHeight={setHeight}
      onLink={open}
    />
  )
}

/**
 * useSame gives back the first HTML while nothing but the signature of its pictures changes. Each answer of the
 * server signs them again, and the page would be drawn again for nothing.
 */
function useSame(html: string) {
  const unsigned = html.replace(/(\bsrc\s*=\s*["'][^"'?]*)\?[^"']*/gi, '$1')
  const [first, setFirst] = useState({ html, unsigned })
  if (first.unsigned === unsigned) return first.html
  setFirst({ html, unsigned })
  return html
}
