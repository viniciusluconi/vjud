import { useState } from 'react'
import { useWindowDimensions } from 'react-native'

import { openLink } from '@/navigation/links'
import { onSignOut } from '@/session'
import { EmailPage } from '../../modules/visualizador'
import { cleanEmail, emailDocument, touchedPicture } from './email'
import { openPictures } from './pictures'
import { MAX_FONT_SCALE } from './Text'

interface Props {
  html: string
}

const KEPT = 50
// How tall each e-mail turned out. One that comes back to the screen has its size from the start, and does not push
// the messages around it.
const heights = new Map<string, number>()
onSignOut(() => heights.clear())

function remember(email: string, height: number) {
  heights.set(email, height)
  if (heights.size > KEPT) heights.delete(heights.keys().next().value!)
}

/**
 * EmailBody shows an e-mail as it was written, in an isolated page: no scripts, no session, no address of the
 * server. Links open outside, and pictures in the viewer.
 */
export function EmailBody({ html }: Props) {
  const { fontScale } = useWindowDimensions()
  const scale = Math.min(fontScale, MAX_FONT_SCALE)
  const email = `${scale} ${withoutSignatures(html)}`
  const [height, setHeight] = useState(heights.get(email) ?? 1)

  const open = (address: string) => {
    const picture = touchedPicture(address)
    if (picture === undefined) void openLink(address)
    else openPictures(cleanEmail(html).pictures, picture)
  }

  return (
    <EmailPage
      html={emailDocument(html, scale)}
      style={{ height }}
      onHeight={(measured) => {
        setHeight(measured)
        remember(email, measured)
      }}
      onLink={open}
    />
  )
}

/** The addresses of its pictures are signed again at each reading, and it is the same e-mail. */
const withoutSignatures = (html: string) =>
  html.replace(/(\bsrc\s*=\s*["'][^"'?]*)\?[^"']*/gi, '$1')
