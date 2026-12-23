import { use, useState, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { runOnJS } from 'react-native-reanimated'

import type { Message } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useCan } from '@/session/store'
import {
  formatDuration,
  isVoiceMessage,
  transcriptState,
  transcriptText,
  type TranscriptState
} from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { fonts } from '@/theme/typography'
import { Avatar } from '@/ui/Avatar'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { fileKey, type FileLike } from './attachments'
import { RowContext } from './context'
import {
  BARS,
  nextRate,
  pausePlayback,
  playRecording,
  rateLabel,
  seekRecording,
  usePlayback,
  useRate,
  useRecording
} from './player'
import { transcribe } from './requests'
import { STATUS_DROP, WithStatus } from './StatusLine'
import { useTranscription } from './transcription'

const WIDTH = 300
const MIN_BAR = 4
const MAX_BAR = 26
// What could not be read has flat bars, as WhatsApp's while they load.
const FLAT = Array<number>(BARS).fill(0.08)
const STEP_SECONDS = 5
const TRANSCRIPT_LINES = 4

interface Props {
  file: FileLike
  message: Message
  outgoing: boolean
  /** Whose photo a voice message has. */
  sender: { name: string; avatar: string | null }
  room: number
  /** The time of the message, when nothing comes under the recording, and its room in a line. */
  status?: ReactNode
  tail: string
}

/** VoiceMessage plays a recording: who sent it, its waveform to move along, its length and its words. */
export function VoiceMessage({ file, message, outgoing, sender, room, status, tail }: Props) {
  const styles = useStyles()
  const { seen } = use(RowContext)
  const recording = useRecording(file, seen)
  const { rate } = useRate()
  const key = fileKey(file)
  const playback = usePlayback((state) => (state.key === key ? state : null))
  const seconds = recording?.seconds || playback?.seconds || 0
  const position = playback?.position ?? 0
  const playing = playback?.state === 'playing'
  const started = playing || playback?.state === 'loading' || position > 0
  const progress = seconds > 0 ? Math.min(1, position / seconds) : 0
  const canAsk = useCan('messages:write')
  const [asking, setAsking] = useState(false)
  const enabled = useTranscription()
  const transcript = transcriptState({
    message,
    requesting: asking,
    // What is still leaving the phone cannot be read on the server.
    enabled: canAsk && enabled && message.id > 0,
    conversationUUID: message.conversation_uuid
  })

  const photo = (
    <View style={styles.photo}>
      {started ? (
        <Pressable
          onPress={nextRate}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('conversation.audio.playbackSpeed')}
          accessibilityValue={{ text: rateLabel(rate) }}
          style={styles.rate}
        >
          <Text size="xs" weight="semibold" color="card" tabular>
            {rateLabel(rate)}
          </Text>
        </Pressable>
      ) : isVoiceMessage(file) ? (
        <>
          <Avatar name={sender.name} uri={sender.avatar} size={44} />
          <Icon
            name="mic-outline-rounded"
            size={16}
            color="primary"
            style={[styles.mic, outgoing ? styles.micLeft : styles.micRight]}
          />
        </>
      ) : (
        <View style={styles.audio}>
          <Icon name="headphones-outline-rounded" size={20} color="primaryForeground" />
        </View>
      )}
    </View>
  )

  return (
    <View style={{ width: Math.min(WIDTH, room) }}>
      <View style={styles.player}>
        {outgoing ? null : photo}
        <Pressable
          onPress={() => (playing ? pausePlayback() : void playRecording(file))}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t(playing ? 'conversation.audio.pause' : 'conversation.audio.play')}
          style={styles.play}
        >
          {playback?.state === 'loading' ? (
            <Spinner size={20} color="mutedForeground" />
          ) : (
            <Icon
              name={playing ? 'pause-rounded' : 'play-arrow-rounded'}
              size={24}
              color="mutedForeground"
            />
          )}
        </Pressable>
        <View style={styles.wave}>
          <Waveform
            levels={recording?.levels ?? FLAT}
            progress={progress}
            time={formatDuration(position)}
            onSeek={(fraction) => seekRecording(file, fraction * seconds)}
            onStep={(step) => seekRecording(file, Math.min(Math.max(position + step, 0), seconds))}
            disabled={!seconds}
          />
          <Text size="11" color="mutedForeground" tabular>
            {formatDuration(started ? position : seconds)}
          </Text>
        </View>
        {outgoing ? photo : null}
        {transcript || !status ? null : <View style={styles.status}>{status}</View>}
      </View>
      {transcript ? (
        <Transcript
          state={transcript}
          text={transcriptText(message)}
          status={status}
          tail={tail}
          onAsk={
            canAsk
              ? async () => {
                  setAsking(true)
                  await transcribe(message)
                  setAsking(false)
                }
              : undefined
          }
        />
      ) : null}
    </View>
  )
}

interface WaveformProps {
  levels: number[]
  progress: number
  time: string
  disabled: boolean
  onSeek: (fraction: number) => void
  onStep: (seconds: number) => void
}

/** Waveform goes to where it is touched, and follows the finger. */
function Waveform({ levels, progress, time, disabled, onSeek, onStep }: WaveformProps) {
  const styles = useStyles()
  const [width, setWidth] = useState(0)
  const played = Math.round(progress * BARS)
  const seek = (x: number) => onSeek(Math.min(Math.max(x / width, 0), 1))
  const enabled = !disabled && width > 0
  const gesture = Gesture.Race(
    Gesture.Pan()
      .enabled(enabled)
      .activeOffsetX([-4, 4])
      .failOffsetY([-12, 12])
      .onUpdate(({ x }) => runOnJS(seek)(x)),
    Gesture.Tap()
      .enabled(enabled)
      .onEnd(({ x }) => runOnJS(seek)(x))
  )
  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        hitSlop={6}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('conversation.audio.position')}
        accessibilityValue={{ text: time }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) =>
          onStep(nativeEvent.actionName === 'increment' ? STEP_SECONDS : -STEP_SECONDS)
        }
        style={styles.bars}
      >
        {levels.map((level, index) => (
          <View
            key={index}
            style={[
              styles.bar,
              { height: Math.round(MIN_BAR + level * (MAX_BAR - MIN_BAR)) },
              index < played && styles.barPlayed
            ]}
          />
        ))}
        <View style={[styles.knob, { left: `${progress * 100}%` }]} />
      </View>
    </GestureDetector>
  )
}

const NO_WORDS = {
  empty: 'conversation.audio.transcriptEmpty',
  unsupported: 'conversation.audio.transcriptUnsupported',
  failed: 'conversation.audio.transcriptFailed'
} as const

interface TranscriptProps {
  state: TranscriptState
  text: string
  status?: ReactNode
  tail: string
  onAsk?: () => void
}

/** Transcript is what was said in a recording, or how reading it is going. */
function Transcript({ state, text, status, tail, onAsk }: TranscriptProps) {
  const styles = useStyles()
  const { unfold } = use(RowContext)
  const [lines, setLines] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const cut = !expanded && lines > TRANSCRIPT_LINES
  const room = status ? tail : ''

  const link = (label: string, onPress?: () => void) => (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.link}
    >
      <Text color="link">
        {label}
        {room}
      </Text>
    </Pressable>
  )
  const line =
    state === 'done' ? (
      cut ? (
        <>
          <Text numberOfLines={TRANSCRIPT_LINES}>{text}</Text>
          {link(t('conversation.audio.readMore'), () => {
            unfold()
            setExpanded(true)
          })}
        </>
      ) : (
        <Text
          // One line more than what is shown is enough to know that it does not fit.
          numberOfLines={expanded ? undefined : TRANSCRIPT_LINES + 1}
          onTextLayout={({ nativeEvent }) => setLines(nativeEvent.lines.length)}
        >
          {text}
          {room}
        </Text>
      )
    ) : state === 'pending' ? (
      <View style={styles.pending}>
        <Spinner size={14} color="mutedForeground" />
        <Text color="mutedForeground">
          {t('conversation.audio.transcribing')}
          {room}
        </Text>
      </View>
    ) : state === 'available' ? (
      link(t('conversation.audio.transcribe'), onAsk)
    ) : (
      <>
        <Text color="mutedForeground" style={state === 'empty' && styles.italic}>
          {t(NO_WORDS[state])}
          {room}
        </Text>
        {state === 'failed' && onAsk ? link(t('conversation.audio.transcriptRetry'), onAsk) : null}
      </>
    )

  return (
    <View style={styles.transcript}>
      {status ? <WithStatus status={status}>{line}</WithStatus> : line}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  player: {
    flexDirection: 'row',
    gap: space(2.5),
    paddingTop: space(1),
    paddingBottom: STATUS_DROP
  },
  photo: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mic: { position: 'absolute', bottom: 0 },
  micLeft: { left: -4 },
  micRight: { right: -4 },
  rate: {
    minWidth: 40,
    minHeight: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(2),
    borderRadius: 999,
    backgroundColor: colors.mutedForeground
  },
  audio: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    backgroundColor: colors.primary
  },
  play: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  // The waveform is in the middle of the photo's height, and the time under it.
  wave: { flex: 1, paddingTop: 6, gap: space(2.5) },
  bars: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 32
  },
  bar: { width: 3, borderRadius: 2, backgroundColor: withAlpha(colors.foreground, 0.25) },
  barPlayed: { backgroundColor: withAlpha(colors.foreground, 0.6) },
  knob: {
    position: 'absolute',
    top: 10,
    width: 12,
    height: 12,
    marginLeft: -6,
    borderRadius: 6,
    backgroundColor: colors.primary
  },
  status: { position: 'absolute', right: 0, bottom: 0 },
  transcript: { paddingTop: space(2) },
  link: { alignSelf: 'flex-start' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
  italic: fonts.italic
}))
