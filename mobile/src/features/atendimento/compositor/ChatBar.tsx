import { useState, type Ref } from 'react'
import { Pressable, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { IconButton } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { isBlank } from './content'
import { EmojiPanel } from './EmojiPanel'
import { FormatBar } from './FormatBar'
import { openPlusMenu, type MenuActions } from './menu'
import { MessageField, type FieldHandle } from './MessageField'
import { ActionChips, QuoteLine } from './Pieces'
import { Suggestions } from './Suggestions'
import type { Composer } from './useComposer'
import { VoiceRecorder } from './voice/VoiceRecorder'
import { Working } from './Working'

const RADIUS = 26
const RADIUS_WITH_QUOTE = 20

interface Props extends MenuActions {
  composer: Composer
  field: Ref<FieldHandle> | undefined
  /** Shows the files chosen for the message. */
  onFiles: () => void
}

/** ChatBar is WhatsApp's rounded bar: what may go with the message, the text, and the microphone or send. */
export function ChatBar({ composer, field, onFiles, ...menu }: Props) {
  const styles = useStyles()
  const [recording, setRecording] = useState(false)
  const [emoji, setEmoji] = useState(false)
  const { kind, content, canReply, generating, sending, choosing, selection, quote } = composer
  const isNote = kind === 'private_note'
  const blank = isBlank(content)
  // While the AI writes, what is in the field may be what it was asked for, and not for the contact to read.
  const ready = !blank && !generating
  const selecting = selection.start !== selection.end && !recording

  return (
    <View style={styles.bar}>
      {recording ? null : emoji ? (
        <EmojiPanel onPick={composer.insert} />
      ) : (
        <Suggestions composer={composer} />
      )}
      {isNote ? (
        <View style={styles.note}>
          <Icon name="sticky-note-2-outline-rounded" size={14} color="mutedForeground" />
          <Text size="xs" weight="medium" color="mutedForeground" style={styles.noteText}>
            {t('globals.terms.privateNote', 1)}
          </Text>
          {/* What is being recorded for the team does not become an answer. */}
          {canReply && !recording ? (
            <Pressable
              onPress={() => composer.switchTo('reply')}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('globals.terms.reply', 1)}
              style={styles.noteClose}
            >
              <Icon name="close-rounded" size={14} color="mutedForeground" />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ActionChips writing={composer} style={styles.above} />
      {content.files.length ? (
        <Pressable
          onPress={onFiles}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityHint={t('conversation.media.sendPreview')}
          style={styles.files}
        >
          <Icon name="attach-file-rounded" size={16} color="mutedForeground" />
          <Text weight="medium">
            {t('app.composer.files', { count: content.files.length }, content.files.length)}
          </Text>
          <Icon name="chevron-right-rounded" size={16} color="mutedForeground" />
        </Pressable>
      ) : null}
      {selecting ? (
        <View style={styles.format}>
          <FormatBar writing={composer} />
        </View>
      ) : null}

      <View style={[styles.pill, quote && styles.pillWithQuote, isNote && styles.private]}>
        <QuoteLine composer={composer} />
        {recording ? (
          <VoiceRecorder composer={composer} onClose={() => setRecording(false)} />
        ) : (
          <View style={styles.row}>
            <IconButton
              icon="add-rounded"
              label={t('globals.terms.more')}
              loading={choosing}
              onPress={() => void openPlusMenu(composer, menu)}
            />
            <IconButton
              icon="mood-outline-rounded"
              label={emoji ? t('app.composer.closeEmoji') : t('globals.messages.addEmoji')}
              color={emoji ? 'primary' : undefined}
              onPress={() => setEmoji(!emoji)}
            />
            <View style={styles.field}>
              <MessageField
                ref={field}
                value={content.text}
                onChangeText={composer.onChangeText}
                onSelect={composer.onSelect}
                onFocus={() => setEmoji(false)}
                onBlur={composer.onBlur}
                placeholder={t('globals.terms.typeMessage')}
                label={isNote ? t('globals.terms.privateNote', 1) : undefined}
                style={styles.text}
              />
            </View>
            {generating ? (
              <View style={styles.spinner}>
                <Spinner size={16} color="mutedForeground" />
              </View>
            ) : null}
            {blank && !sending && !generating ? (
              <IconButton
                icon="mic-outline-rounded"
                label={t('conversation.voice.record')}
                onPress={() => setRecording(true)}
              />
            ) : (
              <IconButton
                icon="send-rounded"
                label={t('globals.messages.send')}
                variant={ready ? 'default' : 'ghost'}
                color={ready ? undefined : 'mutedForeground'}
                disabled={!ready}
                loading={sending}
                onPress={() => void composer.send()}
                style={styles.send}
              />
            )}
          </View>
        )}
        {generating ? <Working radius={quote ? RADIUS_WITH_QUOTE : RADIUS} /> : null}
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  bar: { paddingHorizontal: space(2), paddingTop: space(1), paddingBottom: space(2) },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    paddingHorizontal: space(3),
    marginBottom: space(1.5)
  },
  noteText: { flex: 1 },
  noteClose: { padding: space(2) },
  above: { marginBottom: space(2) },
  files: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1.5),
    minHeight: 36,
    marginBottom: space(2),
    paddingHorizontal: space(3),
    borderRadius: 999,
    backgroundColor: colors.card,
    boxShadow: shadows.composer
  },
  format: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    marginBottom: space(2),
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    backgroundColor: colors.card,
    boxShadow: shadows.composer
  },
  pill: {
    minHeight: 52,
    padding: space(1.5),
    borderRadius: RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.card,
    boxShadow: shadows.composer
  },
  pillWithQuote: { borderRadius: RADIUS_WITH_QUOTE },
  private: { backgroundColor: colors.private },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  field: { flex: 1, minHeight: 40, justifyContent: 'center', padding: space(1.5) },
  text: { fontSize: 15, lineHeight: 20, maxHeight: 144 },
  spinner: { height: 40, justifyContent: 'center', marginRight: space(1) },
  // Without something to send it rests plain, not faded.
  send: { opacity: 1 }
}))
