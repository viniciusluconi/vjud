import type { ComponentProps, ReactNode } from 'react'
import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { fileKey, type FileLike, type groupFiles } from './attachments'
import { bubble } from './Bubble'
import { DocumentCard } from './DocumentCard'
import { MediaGrid } from './MediaGrid'
import { VoiceMessage } from './VoiceMessage'

/** The widest a recording is, with the room around it. */
const VOICE_WIDTH = 302

interface Props
  extends
    Pick<ComponentProps<typeof MediaGrid>, 'box' | 'onRatio' | 'shade' | 'sending'>,
    Pick<ComponentProps<typeof VoiceMessage>, 'message' | 'outgoing' | 'sender' | 'tail'> {
  files: ReturnType<typeof groupFiles<FileLike>>
  /** Pictures and documents go to the edges of the bubble, which is then as wide as the column. */
  framed: boolean
  column: number
  /** The time of the message, when the last recording has it. */
  status?: ReactNode
  onOpen: (file: FileLike) => void
}

/** MessageFiles are the photos, the recordings and the documents of a message, in its bubble. */
export function MessageFiles({
  files: { media, audio, documents },
  framed,
  column,
  box,
  onRatio,
  shade,
  sending,
  status,
  onOpen,
  ...voice
}: Props) {
  const styles = useStyles()
  const inside = column - 2 * bubble.paddingHorizontal
  return (
    <View style={!framed && styles.files}>
      {media.length ? (
        <View style={!framed && styles.card}>
          <MediaGrid
            files={media}
            box={box}
            onRatio={onRatio}
            shade={shade}
            sending={sending}
            onOpen={onOpen}
          />
        </View>
      ) : null}
      {audio.map((file, index) => (
        <View
          key={fileKey(file)}
          style={framed ? styles.padded : documents.length > 0 && styles.overDocument}
        >
          <VoiceMessage
            {...voice}
            file={file}
            room={Math.min(VOICE_WIDTH - 2 * bubble.paddingHorizontal, inside)}
            status={index === audio.length - 1 ? status : undefined}
          />
        </View>
      ))}
      {documents.map((file) => (
        <View key={fileKey(file)} style={framed && styles.inset}>
          <DocumentCard
            file={file}
            room={framed ? column - 2 * bubble.inset : inside}
            onOpen={onOpen}
          />
        </View>
      ))}
    </View>
  )
}

const { inset, paddingHorizontal, paddingVertical } = bubble

const useStyles = createStyles(() => ({
  files: { gap: space(1) },
  card: { overflow: 'hidden', borderRadius: bubble.cardRadius },
  padded: { paddingHorizontal, paddingTop: paddingVertical },
  // The length of a recording goes below its own place.
  overDocument: { marginBottom: space(1) },
  inset: { margin: inset, marginBottom: 0 }
}))
