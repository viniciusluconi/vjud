import { View } from 'react-native'

import type { Message, MessageMeta } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { createStyles, space, withAlpha } from '@/theme'
import { Text } from '@/ui/Text'

export const hasEnvelope = ({ meta }: Message) => Boolean(meta.subject || linesOf(meta).length)

const linesOf = ({ from, to, cc, bcc }: MessageMeta) =>
  (
    [
      [t('globals.terms.from'), from],
      [t('globals.terms.to'), to],
      [t('replyBox.cc'), cc],
      [t('replyBox.bcc'), bcc]
    ] as const
  ).filter(([, addresses]) => addresses?.length)

/** Envelope is the subject of an e-mail and who it went to. */
export function Envelope({ message: { meta } }: { message: Message }) {
  const styles = useStyles()
  const lines = linesOf(meta)
  return (
    <View style={styles.envelope}>
      {meta.subject ? <Text size="xs">{meta.subject}</Text> : null}
      <View style={styles.lines}>
        {lines.map(([label, addresses]) => (
          <Text key={label} size="xs">
            <Text size="xs" color="mutedForeground">
              {`${label}: `}
            </Text>
            {addresses!.join(', ')}
          </Text>
        ))}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  envelope: {
    gap: space(1),
    marginBottom: space(2),
    paddingBottom: space(1),
    borderBottomWidth: 1,
    borderBottomColor: withAlpha(colors.mutedForeground, 0.2)
  },
  lines: { gap: space(0.5) }
}))
