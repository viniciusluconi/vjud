import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  ZoomIn
} from 'react-native-reanimated'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { useEmojiKeyboard } from '@/lib/useEmojiKeyboard'
import { type } from '@/theme/typography'
import { Glass, OnGlass } from '@/ui/Glass'
import { MAX_FONT_SCALE } from '@/ui/Text'
import type { FileSource } from './files'
import { MessageField, type FieldHandle, type FieldProps } from './MessageField'
import { barPadding, CIRCLE, EDGE, FIELD, GAP, Round, SLOT } from './Round'
import { Tray, useTray, type TrayItem } from './Tray'
import { Microphone } from './voice/Microphone'
import { VoiceRecorder, type RecorderHandle } from './voice/VoiceRecorder'
import { Working } from './Working'

const TEXT = type('base')
const LINE = 22
const LINES = 6
const PADDING = (FIELD - LINE) / 2
/** What does not fit goes behind this much of the field's edge. */
const RIM = 2
/** What the four buttons and the room around them take of a line, and the word that waits in the field. */
const BESIDE = 2 * EDGE + 3 * (CIRCLE + GAP) + SLOT
const WORD = 80
const RADIUS = FIELD / 2

interface Props extends Pick<
  FieldProps,
  'value' | 'onChangeText' | 'onSelect' | 'onBlur' | 'placeholder' | 'label'
> {
  field: RefObject<FieldHandle | null> | undefined
  /** It has the colour of what only the office reads. */
  isNote?: boolean

  /** Over the bar. It is told when a voice message is being recorded. */
  over?: (recording: boolean) => ReactNode
  /** Over the field, what may complete what is written. */
  suggestions?: ReactNode
  /** In the field, over the text: the message being answered, and what goes with this one. */
  quote?: ReactNode
  attached?: ReactNode

  /** What the "+" shows. */
  tray: TrayItem[]
  /** Puts files in the message. Without it there is no camera beside the field. */
  onChoose?: (source: FileSource) => void
  /** The files are on their way from the iPhone's own screen. */
  choosing?: boolean

  /** There is nothing to send. */
  blank: boolean
  sending: boolean
  /** Something else is writing in the field: what is there is not to be sent. */
  busy?: boolean
  onSend: () => void
  /**
   * Sends a voice message by itself. It rejects when it cannot, and what was recorded stays. Without it there is no
   * microphone, and what sends is always there.
   */
  onVoice?: (file: UploadFile) => Promise<void>
  /** Takes the place of the microphone while there is nothing to send. */
  instead?: ReactNode
}

/**
 * WritingBar is WhatsApp's: pieces of glass over the conversation. A field that grows with what is in it, between a "+",
 * which opens a tray in the place of the keyboard, and the camera and the microphone, which give their place to what
 * sends.
 */
export function WritingBar({
  field,
  isNote,
  over,
  suggestions,
  quote,
  attached,
  tray,
  onChoose,
  choosing,
  blank,
  sending,
  busy = false,
  onSend,
  onVoice,
  instead,
  onBlur,
  ...writing
}: Props) {
  const styles = useStyles()
  const { fontScale, width, height: screen } = useWindowDimensions()
  const scale = Math.min(fontScale, MAX_FONT_SCALE)
  // A field with one line, whose middle is also the buttons', whatever the size of the iPhone's letters.
  const line = LINE * scale
  const height = Math.max(FIELD, line + 2 * PADDING)
  // Large letters leave the conversation in sight on a small iPhone too.
  const maxHeight = Math.min(LINES * line, screen / 5) + 2 * (PADDING - RIM)
  // The camera is also in the tray: it gives its place to a field that would have none.
  const hasCamera = onChoose !== undefined && width - BESIDE >= WORD * scale
  const beside = [styles.beside, { height }]

  const [voice, setVoice] = useState<'held' | 'locked' | null>(null)
  const emoji = useEmojiKeyboard()
  const more = useTray()
  const recorder = useRef<RecorderHandle>(null)
  const pulled = useSharedValue(0)
  /** Leaves the microphone recording by itself, unless it no longer is, as when it is not allowed. */
  const lock = () => setVoice((now) => now && 'locked')

  const ready = !blank && !busy
  const speaks = onVoice !== undefined && blank && !sending && !busy

  return (
    <LayoutAnimationConfig skipEntering>
      <View style={styles.bar} pointerEvents="box-none">
        {over?.(voice !== null)}

        <View style={styles.row} pointerEvents="box-none">
          {voice ? null : suggestions}

          {voice ? null : (
            <View style={beside}>
              <Round
                alone
                icon={more.open ? 'keyboard-outline-rounded' : 'add-rounded'}
                label={more.open ? t('app.composer.keyboard') : t('globals.terms.more')}
                loading={choosing}
                onPress={() => (more.open ? field?.current?.focus() : more.show())}
                // As in WhatsApp, the shortest way to the photos.
                onLongPress={
                  onChoose &&
                  (() => {
                    haptics.light()
                    onChoose('media')
                  })
                }
              />
            </View>
          )}

          <Glass
            tint={isNote ? 'private' : undefined}
            style={[styles.field, voice === 'locked' && styles.recorder]}
          >
            <OnGlass value>
              {quote}
              {voice && onVoice ? (
                <VoiceRecorder
                  ref={recorder}
                  composer={{ sendVoice: onVoice }}
                  held={voice === 'held'}
                  pulled={pulled}
                  height={height}
                  onLock={lock}
                  onClose={() => setVoice(null)}
                />
              ) : (
                attached
              )}
              {voice === 'locked' ? null : (
                // Under the recording that the finger holds it stays, and the keyboard with it.
                <View style={[styles.writing, voice && styles.covered]}>
                  <MessageField
                    ref={field}
                    {...writing}
                    onFocus={() => more.hide(true)}
                    onBlur={() => {
                      emoji.close()
                      onBlur?.()
                    }}
                    style={[styles.text, { maxHeight }]}
                  />
                  <View style={beside}>
                    <Round
                      icon={emoji.isOpen ? 'keyboard-outline-rounded' : 'mood-outline-rounded'}
                      label={
                        emoji.isOpen ? t('app.composer.keyboard') : t('globals.messages.addEmoji')
                      }
                      onPress={() => {
                        if (emoji.isOpen) return emoji.close()
                        void emoji.open()
                        field?.current?.focus()
                      }}
                    />
                  </View>
                </View>
              )}
              {busy ? <Working radius={RADIUS} /> : null}
            </OnGlass>
          </Glass>

          {onChoose && hasCamera && !voice ? (
            <Aside shown={speaks} style={beside}>
              <Round
                alone
                icon="photo-camera-outline-rounded"
                label={t('app.composer.camera')}
                disabled={choosing || !speaks}
                onPress={() => onChoose('camera')}
              />
            </Aside>
          ) : null}
          {voice === 'locked' ? null : speaks && instead && !voice ? (
            <Animated.View key="instead" entering={ZoomIn.duration(150)} style={beside}>
              {instead}
            </Animated.View>
          ) : speaks ? (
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
                alone
                icon="send-rounded"
                label={t('globals.messages.send')}
                disabled={!ready && !sending}
                loading={sending || busy}
                onPress={onSend}
              />
            </Animated.View>
          )}
        </View>
        {more.mounted ? <Tray items={tray} tray={more} onRecent={onChoose} /> : null}
      </View>
    </LayoutAnimationConfig>
  )
}

/** Aside gives the place of a button to the field, which widens as the button shrinks, and takes it back. */
function Aside({
  shown,
  style,
  children
}: {
  shown: boolean
  style: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const there = useSharedValue(shown ? 1 : 0)
  useEffect(() => {
    there.set(withTiming(shown ? 1 : 0, GIVES_PLACE))
  }, [there, shown])
  const sized = useAnimatedStyle(() => ({
    width: there.get() * CIRCLE,
    marginLeft: (there.get() - 1) * GAP,
    transform: [{ scale: there.get() }]
  }))
  return (
    <Animated.View
      style={[style, { alignItems: 'center' }, sized]}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
    >
      {children}
    </Animated.View>
  )
}

const GIVES_PLACE = { duration: 200, easing: Easing.out(Easing.cubic) }

const useStyles = createStyles(() => ({
  bar: { gap: space(2), ...barPadding },
  // What is over the bar grows upwards, and its buttons stay by the last line.
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP, paddingHorizontal: EDGE },
  beside: { justifyContent: 'center' },
  field: { flex: 1, minHeight: FIELD, borderRadius: RADIUS },
  recorder: { borderRadius: 26 },
  writing: { flexDirection: 'row', alignItems: 'flex-end' },
  covered: { opacity: 0, pointerEvents: 'none' },
  text: {
    ...TEXT,
    flex: 1,
    minWidth: 0,
    marginVertical: RIM,
    paddingLeft: space(3),
    paddingVertical: PADDING - RIM
  }
}))
