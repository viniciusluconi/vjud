import { View } from 'react-native'

import type { MissingMedia } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { formatFileSize } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { Text } from '@/ui/Text'
import { bubble } from './Bubble'

/** MissingFile is a file that is not saved here, in the shape of a document: what it is, and why it is not. */
export function MissingFile({ missing }: { missing: MissingMedia }) {
  const styles = useStyles()
  const { type, filename, size = 0, reason } = missing
  return (
    <View accessible style={styles.card}>
      <Icon
        name={reason === 'pending' ? 'downloading-rounded' : 'file-save-off-outline-rounded'}
        size={32}
        color="mutedForeground"
      />
      <View style={styles.text}>
        <Text numberOfLines={2}>
          {[filename || t(`conversation.media.${type}`), formatFileSize(size, 'pt-BR')]
            .filter(Boolean)
            .join(' •\u00a0')}
        </Text>
        <Text size="12" color="mutedForeground">
          {t(`conversation.whatsapp.missingMedia.${reason}`)}
        </Text>
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    padding: space(2.5),
    borderRadius: bubble.cardRadius,
    backgroundColor: colors.chatQuote
  },
  text: { flex: 1, minWidth: 0, gap: 1 }
}))
