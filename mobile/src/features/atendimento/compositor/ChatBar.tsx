import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { useWindowDimensions, View } from 'react-native'
import Animated, { LayoutAnimationConfig, useSharedValue, ZoomIn } from 'react-native-reanimated'

import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { type } from '@/theme/typography'
import { Glass, OnGlass } from '@/ui/Glass'
import { MAX_FONT_SCALE } from '@/ui/Text'
import { isBlank } from './content'
import { EmojiPanel } from './EmojiPanel'
import { FormatBar } from './FormatBar'
import { MessageField, type FieldHandle } from './MessageField'
import { ActionChips, NoteLabel, QuoteLine, WaitingFiles } from './Pieces'
import { Round, ROUND } from './Round'
import { Suggestions } from './Suggestions'
import { openTray, type TrayActions } from './Tray'
import type { Composer } from './useComposer'
import { Microphone } from './voice/Microphone'
import { VoiceRecorder, type RecorderHandle } from './voice/VoiceRecorder'
import { Working } from './Working'

const TEXT = type('base')
const LINE = 22
const LINES = 6
const PADDING = (ROUND - LINE) / 2
/** What does not fit goes behind this much of the field's edge. */
const EDGE = 4
/** What the four buttons and the room around them take of a line, and the word that waits in the field. */
const BESIDE = 230
const WORD = 80
const RADIUS = ROUND / 2

interface Props extends TrayActions {
  composer: Composer
  field: RefObject<FieldHandle | null> | undefined
  /** Over the bar, such as how WhatsApp's 24 hours are. */
  notice?: ReactNode
  /** Shows the files chosen for the message. */
  onFiles: () => void
}

/**
 * ChatBar is WhatsApp's: circles of glass around a field that grows with what is in it. It floats over the
 * conversation, with nothing behind it.
 */
export function ChatBar({ composer, field, notice, onFiles, ...tray }: Props) {
  const styles = useStyles()
  const { fontScale, width, height: screen } = useWindowDimensions()
  const scale = Math.min(fontScale, MAX_FONT_SCALE)
  // A field with one line, whose middle is also the buttons', whatever the size of the iPhone's letters.
  const line = LINE * scale
  const height = Math.max(ROUND, line + 2 * PADDING)
  // Large letters leave the conversation in sight on a small iPhone too.
  const maxHeight = Math.min(LINES * line, screen / 5) + 2 * (PADDING - EDGE)
  // The camera is also in the tray: it gives its place to a field that would have none.
  const hasCamera = width - BESIDE >= WORD * scale
  const beside = [styles.beside, { height }]

  const [voice, setVoice] = useState<'held' | 'locked' | null>(null)
  const [emoji, setEmoji] = useState(false)
  const recorder = useRef<RecorderHandle>(null)
  const pulled = useSharedValue(0)
  /** Leaves the microphone recording by itself, unless it no longer is, as when it is not allowed. */
  const lock = () => setVoice((now) => now && 'locked')

  const { kind, content, generating, sending, choosing, selection } = composer
  const isNote = kind === 'private_note'
  const blank = isBlank(content)
  // While the AI writes, what is in the field may be what it was asked for, and not for the contact to read.
  const ready = !blank && !generating
  const speaks = blank && !sending && !generating
  const selecting = selection.start !== selection.end && !voice && !emoji

  return (
    <LayoutAnimationConfig skipEntering>
      <View style={styles.bar} pointerEvents="box-none">
        {notice}
        {isNote ? <NoteLabel composer={composer} busy={voice !== null} /> : null}
        {selecting ? (
          <Glass style={styles.format}>
            <FormatBar writing={composer} />
          </Glass>
        ) : null}

        <View style={styles.row} pointerEvents="box-none">
          {voice ? null : emoji ? (
            <EmojiPanel onPick={composer.insert} />
          ) : (
            <Suggestions composer={composer} />
          )}

          {voice ? null : (
            <View style={beside}>
              <Round
                icon="add-rounded"
                size={25}
                label={t('globals.terms.more')}
                loading={choosing}
                onPress={() => void openTray(composer, tray)}
                // As in WhatsApp, the shortest way to the photos.
                onLongPress={() => {
                  haptics.light()
                  tray.onChoose('media')
                }}
              />
            </View>
          )}

          <Glass
            tint={isNote ? 'private' : undefined}
            style={[styles.field, voice === 'locked' && styles.recorder]}
          >
            <OnGlass value>
              <QuoteLine composer={composer} />
              {voice ? (
                <VoiceRecorder
                  ref={recorder}
                  composer={composer}
                  held={voice === 'held'}
                  pulled={pulled}
                  height={height}
                  onLock={lock}
                  onClose={() => setVoice(null)}
                />
              ) : (
                <>
                  <WaitingFiles count={content.files.length} onPress={onFiles} />
                  <ActionChips writing={composer} style={styles.chips} />
                </>
              )}
              {voice === 'locked' ? null : (
                // Under the recording that the finger holds it stays, and the keyboard with it.
                <View style={[styles.writing, voice && styles.covered]}>
                  <MessageField
                    ref={field}
                    value={content.text}
                    onChangeText={composer.onChangeText}
                    onSelect={composer.onSelect}
                    onFocus={() => setEmoji(false)}
                    onBlur={composer.onBlur}
                    placeholder={
                      isNote ? t('globals.terms.note', 1) : t('globals.terms.message', 1)
                    }
                    label={isNote ? t('globals.terms.privateNote', 1) : undefined}
                    style={[styles.text, { maxHeight }]}
                  />
                  <View style={beside}>
                    <Round
                      icon={emoji ? 'keyboard-outline-rounded' : 'mood-outline-rounded'}
                      label={emoji ? t('app.composer.closeEmoji') : t('globals.messages.addEmoji')}
                      onPress={() => {
                        setEmoji(!emoji)
                        if (emoji) field?.current?.focus()
                      }}
                    />
                  </View>
                </View>
              )}
              {generating ? <Working radius={RADIUS} /> : null}
            </OnGlass>
          </Glass>

          {speaks && hasCamera && !voice ? (
            <Animated.View key="camera" entering={ZoomIn.duration(150)} style={beside}>
              <Round
                icon="photo-camera-outline-rounded"
                size={24}
                label={t('app.composer.camera')}
                disabled={choosing}
                onPress={() => tray.onChoose('camera')}
              />
            </Animated.View>
          ) : null}
          {voice === 'locked' ? null : speaks ? (
            <Animated.View key="microphone" entering={ZoomIn.duration(150)} style={beside}>
              <Microphone
                held={voice === 'held'}
                pulled={pulled}
                onTouch={() => setVoice('locked')}
                onHold={() => setVoice('held')}
                // The finger may leave before the recorder is drawn.
                onRelease={() => (recorder.current ? recorder.current.release() : lock())}
                onCancel={() => (recorder.current ? recorder.current.cancel() : setVoice(null))}
                onLock={() => {
                  haptics.light()
                  lock()
                }}
              />
            </Animated.View>
          ) : (
            <Animated.View key="send" entering={ZoomIn.duration(150)} style={beside}>
              <Round
                main
                icon="send-rounded"
                label={t('globals.messages.send')}
                disabled={!ready && !sending}
                loading={sending || generating}
                onPress={() => void composer.send()}
              />
            </Animated.View>
          )}
        </View>
      </View>
    </LayoutAnimationConfig>
  )
}

const useStyles = createStyles(() => ({
  bar: { gap: space(2), paddingHorizontal: space(4), paddingBottom: space(2) },
  format: {
    alignSelf: 'center',
    maxWidth: '100%',
    paddingHorizontal: space(1.5),
    paddingVertical: 2
  },
  // What is over the bar grows upwards, and its buttons stay by the last line.
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space(2) },
  beside: { justifyContent: 'center' },
  field: { flex: 1, minHeight: ROUND, borderRadius: RADIUS },
  recorder: { borderRadius: 27 },
  chips: { paddingTop: space(2), paddingHorizontal: space(2) },
  writing: { flexDirection: 'row', alignItems: 'flex-end' },
  covered: { opacity: 0, pointerEvents: 'none' },
  text: {
    ...TEXT,
    flex: 1,
    minWidth: 0,
    marginVertical: EDGE,
    paddingLeft: space(3.5),
    paddingVertical: PADDING - EDGE
  }
}))
