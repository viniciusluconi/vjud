import { useWindowDimensions } from 'react-native'

import { space } from '@/theme'
import { EmojiGrid } from '../conversa/EmojiSheet'
import { Panel } from './Panel'

/** What the panel leaves at its sides, with its border. */
const MARGINS = space(4) + 2

/** EmojiPanel puts emoji in the text, one after the other, as the web's picker does over the bar. */
export function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const { width } = useWindowDimensions()
  return (
    <Panel>
      <EmojiGrid width={width - MARGINS} onPick={onPick} />
    </Panel>
  )
}
