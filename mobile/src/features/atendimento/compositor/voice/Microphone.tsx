import { useEffect } from 'react'
import { View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  ZoomIn,
  type SharedValue
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { Glass } from '@/ui/Glass'
import { CIRCLE, Round } from '../Round'

const HOLD_MS = 200
/** How far the finger goes to the left to throw the recording away, and up to let go without ending it. */
export const CANCEL_AT = -110
const LOCK_AT = -80

const LOCK_WIDTH = 48
const settle = { duration: 150 }

interface Props {
  /** It records for as long as the finger is on it. */
  held: boolean
  /** How far to the left the finger went. */
  pulled: SharedValue<number>
  /** A touch: it records by itself. */
  onTouch: () => void
  onHold: () => void
  onRelease: () => void
  onCancel: () => void
  onLock: () => void
}

/**
 * Microphone begins a voice message, as WhatsApp's: a touch leaves it recording; held, it is sent when the finger
 * lets go, thrown away when the finger goes to the left, and left recording when it goes up.
 */
export function Microphone({ held, pulled, onTouch, onHold, onRelease, onCancel, onLock }: Props) {
  const raised = useSharedValue(0)
  const size = useSharedValue(1)
  /** What the finger did already ended it, though it is still on the screen. */
  const over = useSharedValue(false)
  const goBack = () => {
    'worklet'
    pulled.set(withTiming(0, settle))
    raised.set(withTiming(0, settle))
    size.set(withTiming(1, settle))
  }

  const hold = usePanGesture({
    testID: 'microfone',
    activateAfterLongPress: HOLD_MS,
    onActivate: () => {
      'worklet'
      over.set(false)
      size.set(withTiming(1.3, settle))
      scheduleOnRN(onHold)
    },
    onUpdate: ({ translationX, translationY }) => {
      'worklet'
      if (over.get()) return
      const aside = Math.abs(translationX) > Math.abs(translationY)
      pulled.set(aside ? Math.min(0, translationX) : 0)
      raised.set(aside ? 0 : Math.min(0, translationY))
      if (pulled.get() > CANCEL_AT && raised.get() > LOCK_AT) return
      over.set(true)
      goBack()
      scheduleOnRN(aside ? onCancel : onLock)
    },
    onDeactivate: ({ canceled }) => {
      'worklet'
      // The iPhone took the finger away, as when it asks for the microphone: nothing goes without the person.
      if (!over.get()) scheduleOnRN(canceled ? onLock : onRelease)
    },
    onFinalize: goBack
  })

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: pulled.get() }, { translateY: raised.get() }, { scale: size.get() }]
  }))

  return (
    <View>
      {held ? <LockHint /> : null}
      <GestureDetector gesture={hold}>
        <Animated.View collapsable={false} style={moved}>
          <Round
            main
            alone
            icon="mic-outline-rounded"
            label={t('conversation.voice.record')}
            onPress={onTouch}
          />
        </Animated.View>
      </GestureDetector>
    </View>
  )
}

/** LockHint shows where the finger goes to leave the microphone recording. */
function LockHint() {
  const styles = useStyles()
  const up = useSharedValue(0)
  useEffect(() => {
    up.set(
      withRepeat(withTiming(-4, { duration: 500, easing: Easing.inOut(Easing.quad) }), -1, true)
    )
    return () => cancelAnimation(up)
  }, [up])
  const arrow = useAnimatedStyle(() => ({ transform: [{ translateY: up.get() }] }))
  return (
    <Animated.View entering={ZoomIn.duration(150)} pointerEvents="none" style={styles.lock}>
      <Glass style={styles.capsule}>
        <Icon name="lock-open-right-outline-rounded" size={22} />
        <Animated.View style={arrow}>
          <Icon name="expand-less-rounded" size={18} color="mutedForeground" />
        </Animated.View>
      </Glass>
    </Animated.View>
  )
}

const useStyles = createStyles(() => ({
  lock: {
    position: 'absolute',
    bottom: '100%',
    left: (CIRCLE - LOCK_WIDTH) / 2,
    marginBottom: space(4)
  },
  capsule: {
    width: LOCK_WIDTH,
    height: 113,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space(4)
  }
}))
