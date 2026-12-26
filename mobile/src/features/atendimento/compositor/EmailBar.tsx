import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { oneLine } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { NoteLabel } from './Pieces'
import { barPadding, EDGE, FIELD, GAP, Round } from './Round'
import { itemsOf, Tray, useTray, type TrayActions } from './Tray'
import type { Composer } from './useComposer'
import { Working } from './Working'

const RADIUS = FIELD / 2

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
  const more = useTray()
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
          alone
          icon={more.open ? 'close-rounded' : 'add-rounded'}
          label={more.open ? t('globals.messages.close') : t('globals.terms.more')}
          loading={choosing}
          onPress={() => (more.open ? more.hide() : more.show())}
        />
        <Pressable
          onPress={() => {
            more.hide()
            onOpen()
          }}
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
      {more.mounted ? (
        <Tray items={itemsOf(composer, { onChoose })} leaving={!more.open} onClose={more.hide} />
      ) : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  bar: { gap: space(2), ...barPadding },
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP, paddingHorizontal: EDGE },
  place: { flex: 1 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    minHeight: FIELD,
    paddingHorizontal: space(3.5),
    borderRadius: RADIUS
  },
  text: { flex: 1 }
}))
