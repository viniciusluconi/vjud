import { useWindowDimensions } from 'react-native'

import { space } from '@/theme'
import { EmojiGrid } from '../conversa/EmojiSheet'
import { Panel } from './Panel'

/** EmojiPanel puts emoji in the text, one after the other, over a bar that leaves the same room at its sides. */
export function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const { width } = useWindowDimensions()
  return (
    <Panel>
      <EmojiGrid width={width - 2 * space(4)} onPick={onPick} />
    </Panel>
  )
}
