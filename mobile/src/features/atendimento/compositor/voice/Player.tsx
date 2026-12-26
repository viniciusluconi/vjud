import { useState } from 'react'
import { View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { runOnJS } from 'react-native-reanimated'

import { t } from '@/i18n'
import { barsFor, formatDuration } from '@/shared/atendimento'
import { createStyles, withAlpha } from '@/theme'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { fileKey, type FileLike } from '../../conversa/attachments'
import { pausePlayback, playRecording, seekRecording, usePlayback } from '../../conversa/player'
import { Round } from '../Round'

/** WhatsApp's waveform: how tall and how wide a bar is, and how far one is from the next. */
const HEIGHT = 28
const BAR = 2.5
export const BAR_STEP = 4.3
const KNOB = 12

interface Props {
  /** Unknown until it is heard for the first time, for what was just recorded. */
  file: FileLike | undefined
  prepare: () => Promise<FileLike>
  seconds: number
  /** How loud each moment is, from 0 to 1. */
  levels: number[]
  disabled?: boolean
}

/** Player plays a sound that is still on the phone, with a knob to go to a moment of it. */
export function Player({ file, prepare, seconds, levels, disabled }: Props) {
  const styles = useStyles()
  const [width, setWidth] = useState(0)
  const key = file && fileKey(file)
  const playback = usePlayback((state) => (key && state.key === key ? state : null))
  const playing = playback !== null && playback.state !== 'paused'
  const position = playback?.position ?? 0
  const progress = seconds > 0 ? Math.min(1, position / seconds) : 0
  const bars = barsFor(levels, Math.floor(width / BAR_STEP))

  const withFile = async (action: (known: FileLike) => unknown) => {
    try {
      await action(await prepare())
    } catch (error) {
      toast.error(error)
    }
  }
  const goTo = (moment: number) => {
    const target = Math.min(Math.max(0, moment), seconds)
    if (!disabled) void withFile((known) => seekRecording(known, target))
  }
  const follow = (x: number) => goTo((x / (width || 1)) * seconds)
  const drag = Gesture.Pan()
    .minDistance(0)
    .onBegin(({ x }) => runOnJS(follow)(x))
    .onUpdate(({ x }) => runOnJS(follow)(x))

  return (
    <View style={styles.player}>
      <Round
        icon={playing ? 'pause-rounded' : 'play-arrow-rounded'}
        size={26}
        label={playing ? t('conversation.audio.pause') : t('conversation.voice.play')}
        disabled={disabled}
        onPress={() => (playing ? pausePlayback() : void withFile(playRecording))}
      />
      <GestureDetector gesture={drag}>
        <View
          collapsable={false}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('conversation.voice.position')}
          accessibilityValue={{ text: formatDuration(position) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) =>
            goTo(position + (nativeEvent.actionName === 'increment' ? 1 : -1))
          }
          style={styles.wave}
        >
          {bars.map((level, index) => (
            <SoundBar
              key={index}
              level={level}
              style={index < Math.round(progress * bars.length) ? styles.played : styles.ahead}
            />
          ))}
          <View style={[styles.knob, { left: progress * width - KNOB / 2 }]} />
        </View>
      </GestureDetector>
      <Text size="base" tabular align="right" style={styles.time}>
        {formatDuration(playing || position > 0 ? position : seconds)}
      </Text>
    </View>
  )
}

/** SoundBar is how loud a moment is, as a line of WhatsApp's waveform. */
export function SoundBar({ level, style }: { level: number; style?: object }) {
  const styles = useStyles()
  return <View style={[styles.sound, style, { height: Math.max(BAR, level * HEIGHT) }]} />
}

const useStyles = createStyles((colors) => ({
  player: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center' },
  wave: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    marginHorizontal: KNOB / 2
  },
  sound: { width: BAR, borderRadius: BAR / 2, backgroundColor: colors.mutedForeground },
  played: { backgroundColor: withAlpha(colors.foreground, 0.7) },
  ahead: { backgroundColor: withAlpha(colors.foreground, 0.25) },
  knob: {
    position: 'absolute',
    top: (44 - KNOB) / 2,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: colors.chatAccent
  },
  time: { minWidth: 44 }
}))
