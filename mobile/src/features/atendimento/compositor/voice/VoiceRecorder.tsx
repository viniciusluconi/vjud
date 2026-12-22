import { useEffect, useState } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'

import type { UploadFile } from '@/api/multipart'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { duration, type FileLike } from '../../conversa/attachments'
import { stopPlayback } from '../../conversa/player'
import { askPermission } from '../files'
import type { Composer } from '../useComposer'
import { barsOf } from './levels'
import { Player, SoundBar } from './Player'
import { MicrophoneDenied, useRecorder } from './useRecorder'

const LIVE_BARS = 49
const PAUSED_BARS = 35

/** What the thread's player needs of a file that is still on the phone. */
const asFile = ({ uri, name, type, size = 0 }: UploadFile): FileLike => ({
  uuid: '',
  url: uri,
  name,
  content_type: type,
  size
})

interface Props {
  composer: Composer
  onClose: () => void
}

/**
 * VoiceRecorder takes the place of the bar while a voice message is recorded: it can be thrown away, paused,
 * heard, gone on with and sent.
 */
export function VoiceRecorder({ composer, onClose }: Props) {
  const styles = useStyles()
  const recorder = useRecorder()
  const { state, seconds, levels } = recorder
  const [file, setFile] = useState<FileLike>()
  const [sending, setSending] = useState(false)
  const paused = state === 'paused'

  const record = async () => {
    try {
      await recorder.record()
      haptics.light()
    } catch (error) {
      onClose()
      if (error instanceof MicrophoneDenied) {
        await askPermission(false, t('app.composer.micTitle'), t('app.composer.micDescription'))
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

  return (
    <View style={styles.bar}>
      <IconButton
        icon="delete-outline-rounded"
        label={t('conversation.voice.discard')}
        disabled={sending}
        onPress={() => void discard()}
      />
      {paused ? (
        <>
          <Player
            file={file}
            prepare={prepare}
            seconds={seconds}
            levels={barsOf(levels, PAUSED_BARS)}
            disabled={sending}
          />
          <IconButton
            icon="mic-outline-rounded"
            label={t('conversation.voice.resume')}
            color="destructive"
            disabled={sending}
            onPress={() => {
              stopPlayback()
              setFile(undefined)
              void record()
            }}
          />
        </>
      ) : (
        <>
          <View
            style={styles.elapsed}
            accessible
            accessibilityLabel={`${t('conversation.voice.recording')}, ${duration(seconds)}`}
          >
            {state === 'starting' ? <Spinner size={12} color="mutedForeground" /> : <RedDot />}
            <Text size="base" tabular style={styles.time}>
              {duration(seconds)}
            </Text>
          </View>
          <View style={styles.live}>
            {levels.slice(-LIVE_BARS).map((level, index) => (
              <SoundBar key={Math.max(0, levels.length - LIVE_BARS) + index} level={level} />
            ))}
          </View>
          <IconButton
            icon="pause-circle-outline-rounded"
            label={t('conversation.voice.pause')}
            color="destructive"
            disabled={state === 'starting'}
            onPress={() => void recorder.pause()}
          />
        </>
      )}
      <IconButton
        icon="send-rounded"
        variant="default"
        label={t('conversation.voice.send')}
        disabled={state === 'starting'}
        loading={sending}
        onPress={() => void send()}
      />
    </View>
  )
}

function RedDot() {
  const styles = useStyles()
  const pulse = useSharedValue(1)
  useEffect(() => {
    pulse.set(withRepeat(withTiming(0.5, { duration: 1000 }), -1, true))
    return () => cancelAnimation(pulse)
  }, [pulse])
  const animated = useAnimatedStyle(() => ({ opacity: pulse.get() }))
  return <Animated.View style={[styles.dot, animated]} />
}

const useStyles = createStyles((colors) => ({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space(1),
    minHeight: 40
  },
  elapsed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: space(1)
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.destructive },
  time: { minWidth: 40 },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 1,
    gap: 2,
    width: 196,
    height: 28,
    overflow: 'hidden'
  }
}))
