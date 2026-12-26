import { useEffect, useImperativeHandle, useState, type Ref } from 'react'
import { View } from 'react-native'
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { formatDuration } from '@/shared/atendimento'
import { createStyles, space } from '@/theme'
import { offerSettings } from '@/ui/photo'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { usePulse } from '@/ui/usePulse'
import type { FileLike } from '../../conversa/attachments'
import { stopPlayback } from '../../conversa/player'
import { Round } from '../Round'
import type { Composer } from '../useComposer'
import { CANCEL_AT } from './Microphone'
import { BAR_STEP, Player, SoundBar } from './Player'
import { MicrophoneDenied, useRecorder } from './useRecorder'

/** More than fit in the largest iPhone. */
const LIVE_BARS = 90
/** What is let go before this, in seconds, was a touch: it goes on recording. */
const SHORTEST = 1

/** What the thread's player needs of a file that is still on the phone. */
const asFile = ({ uri, name, type, size = 0 }: UploadFile): FileLike => ({
  uuid: '',
  url: uri,
  name,
  content_type: type,
  size
})

/** What the finger does to a recording that it holds. */
export interface RecorderHandle {
  /** Sends what was said. */
  release: () => void
  /** Throws it away. */
  cancel: () => void
}

interface Props {
  ref: Ref<RecorderHandle>
  composer: Pick<Composer, 'sendVoice'>
  /** The finger is still on the microphone. */
  held: boolean
  /** How far to the left it went. */
  pulled: SharedValue<number>
  /** The height of the field it is over while it is held. */
  height: number
  /** Leaves it recording by itself. */
  onLock: () => void
  onClose: () => void
}

/**
 * VoiceRecorder is what is in the field while a voice message is recorded: it can be thrown away, paused, heard, gone
 * on with and sent.
 */
export function VoiceRecorder({ ref, composer, held, pulled, height, onLock, onClose }: Props) {
  const styles = useStyles()
  const recorder = useRecorder()
  const { state, seconds, levels } = recorder
  const [file, setFile] = useState<FileLike>()
  const [sending, setSending] = useState(false)

  const record = async () => {
    // The microphone would hear it.
    stopPlayback()
    try {
      await recorder.record()
      haptics.light()
    } catch (error) {
      // What was already said stays, paused, to be heard, sent or gone on with.
      if (!seconds) onClose()
      if (error instanceof MicrophoneDenied) {
        await offerSettings(t('app.composer.micTitle'), t('app.composer.micDescription'))
      } else toast.error(t('conversation.voice.micUnavailable'))
    }
  }

  useEffect(() => {
    void record()
    return stopPlayback
    // It begins to record as soon as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const prepare = async () => {
    const ready = asFile(await recorder.file())
    setFile(ready)
    return ready
  }

  const discard = async () => {
    haptics.light()
    await recorder.discard()
    onClose()
  }

  const send = async () => {
    setSending(true)
    stopPlayback()
    try {
      await recorder.pause()
      await composer.sendVoice(await recorder.file())
      onClose()
    } catch (error) {
      // What was recorded stays, to be sent again.
      toast.error(error)
      setSending(false)
    }
  }

  useImperativeHandle(ref, () => ({
    release: () => {
      onLock()
      if (seconds >= SHORTEST) void send()
    },
    cancel: () => void discard()
  }))

  if (held) return <Held seconds={seconds} pulled={pulled} height={height} />

  return (
    <View style={styles.recorder}>
      <View style={styles.sound}>
        {state === 'paused' ? (
          <View style={styles.player}>
            <Player
              file={file}
              prepare={prepare}
              seconds={seconds}
              levels={levels}
              disabled={sending}
            />
          </View>
        ) : (
          <>
            <Elapsed seconds={seconds} style={styles.elapsed} />
            <View style={styles.live}>
              {levels.slice(-LIVE_BARS).map((level, index) => (
                <SoundBar key={Math.max(0, levels.length - LIVE_BARS) + index} level={level} />
              ))}
            </View>
          </>
        )}
      </View>
      <View style={styles.buttons}>
        <Round
          icon="delete-outline-rounded"
          label={t('conversation.voice.discard')}
          disabled={sending}
          onPress={() => void discard()}
        />
        {state === 'paused' ? (
          <Round
            icon="mic-rounded"
            size={26}
            color="destructive"
            label={t('conversation.voice.resume')}
            disabled={sending}
            onPress={() => {
              setFile(undefined)
              void record()
            }}
          />
        ) : (
          <Round
            icon="pause-circle-outline-rounded"
            size={33}
            color="destructive"
            label={t('conversation.voice.pause')}
            loading={state === 'starting'}
            onPress={() => void recorder.pause()}
          />
        )}
        <Round
          main
          icon="send-rounded"
          label={t('conversation.voice.send')}
          disabled={state === 'starting'}
          loading={sending}
          onPress={() => void send()}
        />
      </View>
    </View>
  )
}

/** Held takes the place of the text while the finger is on the microphone. */
function Held({ seconds, pulled, height }: Pick<Props, 'pulled' | 'height'> & { seconds: number }) {
  const styles = useStyles()
  // It goes with the finger, and is gone when the recording is.
  const hint = useAnimatedStyle(() => ({
    opacity: interpolate(pulled.get(), [CANCEL_AT, 0], [0, 1], 'clamp'),
    transform: [{ translateX: pulled.get() / 2 }]
  }))
  return (
    <View style={[styles.held, { height }]}>
      <Animated.View style={usePulse(1, 0.2, 600)}>
        <Icon name="mic-rounded" size={24} color="destructive" />
      </Animated.View>
      <Elapsed seconds={seconds} />
      <View style={styles.slide}>
        <Animated.View style={[styles.hint, hint]}>
          <Text
            adjustsFontSizeToFit
            color="mutedForeground"
            numberOfLines={1}
            style={styles.shrink}
          >
            {t('app.composer.slideToCancel')}
          </Text>
          <Icon name="chevron-left-rounded" size={14} color="mutedForeground" />
        </Animated.View>
      </View>
    </View>
  )
}

function Elapsed({ seconds, style }: { seconds: number; style?: object }) {
  const time = formatDuration(seconds)
  return (
    <Text
      size="lg"
      tabular
      accessibilityLabel={`${t('conversation.voice.recording')}, ${time}`}
      style={style}
    >
      {time}
    </Text>
  )
}

const useStyles = createStyles(() => ({
  held: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(3)
  },
  // It does not go over the time.
  slide: { flex: 1, overflow: 'hidden' },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1)
  },
  shrink: { flexShrink: 1 },
  recorder: { paddingBottom: 7 },
  sound: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingTop: space(1),
    paddingHorizontal: 19,
    gap: space(3)
  },
  // Its button is over the one that throws it away.
  player: { flex: 1, marginLeft: -12 },
  elapsed: { minWidth: 48 },
  live: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: BAR_STEP - 2.5,
    height: 28,
    overflow: 'hidden'
  },
  // The one that sends is as far from the bottom as from the side.
  buttons: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: space(1),
    paddingHorizontal: 7
  }
}))
