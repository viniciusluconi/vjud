import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { oneLine } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { NoteLabel } from './Pieces'
import { Round, ROUND } from './Round'
import { openTray, type TrayActions } from './Tray'
import type { Composer } from './useComposer'
import { Working } from './Working'

const RADIUS = ROUND / 2

interface Props extends Pick<TrayActions, 'onChoose'> {
  composer: Composer
  onOpen: () => void
}

/**
 * EmailBar has the shape of a chat's, for an e-mail: what is written so far, and how many files. It is written in the
 * full editor, which a touch opens.
 */
export function EmailBar({ composer, onOpen, onChoose }: Props) {
  const styles = useStyles()
  const { kind, content, sending, generating, choosing } = composer
  const isNote = kind === 'private_note'
  const written = oneLine(content.text)
  const { length: files } = content.files
  const waiting = files ? t('app.composer.files', { count: files }, files) : ''
  const label = isNote ? t('globals.terms.privateNote', 1) : t('globals.terms.reply', 1)
  return (
    <View style={styles.bar} pointerEvents="box-none">
      {isNote ? <NoteLabel composer={composer} /> : null}
      <View style={styles.row} pointerEvents="box-none">
        <Round
          icon="add-rounded"
          size={25}
          label={t('globals.terms.more')}
          loading={choosing}
          onPress={() => void openTray(composer, { onChoose })}
        />
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={[label, written, waiting].filter(Boolean).join(', ')}
          accessibilityState={{ busy: sending || generating }}
          style={styles.place}
        >
          <Glass interactive tint={isNote ? 'private' : undefined} style={styles.field}>
            <Text
              size="base"
              numberOfLines={1}
              color={written ? 'foreground' : 'mutedForeground'}
              style={styles.text}
            >
              {written || (isNote ? t('globals.terms.note', 1) : t('app.composer.answer'))}
            </Text>
            {files ? (
              <>
                <Icon name="attach-file-rounded" size={18} color="mutedForeground" />
                <Text color="mutedForeground" tabular>
                  {files}
                </Text>
              </>
            ) : null}
            {sending ? <Spinner size={16} color="mutedForeground" /> : null}
            {generating ? <Working radius={RADIUS} /> : null}
          </Glass>
        </Pressable>
      </View>
    </View>
  )
}

const useStyles = createStyles(() => ({
  bar: { gap: space(2), paddingHorizontal: space(4), paddingBottom: space(2) },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  place: { flex: 1 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    minHeight: ROUND,
    paddingHorizontal: space(3.5),
    borderRadius: RADIUS
  },
  text: { flex: 1 }
}))
