import type { ReactNode, RefObject } from 'react'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { isBlank } from './content'
import { FormatBar } from './FormatBar'
import type { FieldHandle } from './MessageField'
import { ActionChips, NoteLabel, QuoteLine, WaitingFiles } from './Pieces'
import { Suggestions } from './Suggestions'
import { itemsOf, type TrayActions } from './Tray'
import type { Composer } from './useComposer'
import { WritingBar } from './WritingBar'

interface Props extends TrayActions {
  composer: Composer
  field: RefObject<FieldHandle | null> | undefined
  /** Over the bar, such as how WhatsApp's 24 hours are. */
  notice?: ReactNode
  /** Shows the files chosen for the message. */
  onFiles: () => void
}

/** ChatBar is where a chat is answered, and where the notes about it are written. */
export function ChatBar({ composer, field, notice, onFiles, ...actions }: Props) {
  const styles = useStyles()
  const { kind, content, selection } = composer
  const isNote = kind === 'private_note'
  const selecting = selection.start !== selection.end
  return (
    <WritingBar
      field={field}
      value={content.text}
      onChangeText={composer.onChangeText}
      onSelect={composer.onSelect}
      onBlur={composer.onBlur}
      // WhatsApp's field is empty; a note says what it is.
      placeholder={isNote ? t('globals.terms.note', 1) : ''}
      label={t(isNote ? 'globals.terms.privateNote' : 'globals.terms.message', 1)}
      isNote={isNote}
      over={(recording) => (
        <>
          {notice}
          {isNote ? <NoteLabel composer={composer} busy={recording} /> : null}
          {selecting && !recording ? (
            <Glass style={styles.format}>
              <FormatBar writing={composer} />
            </Glass>
          ) : null}
        </>
      )}
      suggestions={<Suggestions composer={composer} />}
      quote={<QuoteLine composer={composer} />}
      attached={
        <>
          <WaitingFiles count={content.files.length} onPress={onFiles} />
          <ActionChips writing={composer} style={styles.chips} />
        </>
      }
      tray={itemsOf(composer, actions)}
      onChoose={actions.onChoose}
      choosing={composer.choosing}
      blank={isBlank(content)}
      sending={composer.sending}
      // While the AI writes, what is in the field may be what it was asked for, and not for the contact to read.
      busy={composer.generating}
      onSend={() => void composer.send()}
      onVoice={composer.sendVoice}
    />
  )
}

const useStyles = createStyles(() => ({
  format: {
    alignSelf: 'center',
    maxWidth: '100%',
    paddingHorizontal: space(1.5),
    paddingVertical: 2
  },
  chips: { paddingTop: space(2), paddingHorizontal: space(2) }
}))
