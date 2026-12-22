import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { KeyboardAvoidingView } from 'react-native-keyboard-controller'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { createStyles, easing, space } from '@/theme'
import { shadows, veil } from '@/theme/effects'
import { ModalFrame } from './ModalFrame'
import { Text } from './Text'

interface ContentProps {
  visible: boolean
  onRequestClose: () => void
  title: string
  description?: string
  children?: ReactNode
  /** The buttons, the main one first: they stack with it on top. */
  footer: ReactNode
  /** Whether a touch outside closes it. Questions that need an answer keep it off. */
  dismissable?: boolean
}

const OPEN_MS = 200
const CLOSE_MS = 100
const ease = Easing.bezier(...easing.out)

/** Dialog is the web's dialog at a phone's width: a centred box over the screen. */
export function Dialog({ onClosed, ...props }: ContentProps & { onClosed: () => void }) {
  const [gone, setGone] = useState(false)
  return (
    <ModalFrame
      active={props.visible}
      gone={gone}
      onRequestClose={props.onRequestClose}
      onClosed={onClosed}
    >
      <Content {...props} onGone={() => setGone(true)} />
    </ModalFrame>
  )
}

function Content({
  visible,
  onRequestClose,
  onGone,
  title,
  description,
  children,
  footer,
  dismissable = false
}: ContentProps & { onGone: () => void }) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReducedMotion()
  const shown = useSharedValue(0)

  useEffect(() => {
    const duration = visible ? OPEN_MS : CLOSE_MS
    shown.set(
      withTiming(visible ? 1 : 0, { duration, easing: ease }, (finished) => {
        if (finished && !visible) runOnJS(onGone)()
      })
    )
    // `onGone` only sets a state: a new one does not start the animation again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, shown])

  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }))
  const box = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: reduceMotion ? [] : [{ scale: 0.95 + 0.05 * shown.get() }]
  }))

  return (
    <>
      <Animated.View style={[styles.veil, fade]}>
        <Pressable
          style={styles.fill}
          onPress={dismissable ? onRequestClose : undefined}
          accessible={false}
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior="padding"
        style={[
          styles.center,
          { paddingTop: insets.top + space(4), paddingBottom: insets.bottom + space(4) }
        ]}
        pointerEvents="box-none"
      >
        <Animated.View style={[styles.box, box]} accessibilityViewIsModal>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            alwaysBounceVertical={false}
          >
            <View style={styles.header}>
              <Text size="lg" weight="semibold" align="center" accessibilityRole="header">
                {title}
              </Text>
              {description ? (
                <Text color="mutedForeground" align="center">
                  {description}
                </Text>
              ) : null}
            </View>
            {children}
          </ScrollView>
          <View style={styles.footer}>{footer}</View>
        </Animated.View>
      </KeyboardAvoidingView>
    </>
  )
}

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  veil: { ...StyleSheet.absoluteFill, backgroundColor: veil },
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: space(4) },
  box: {
    flexShrink: 1,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 24,
    borderCurve: 'continuous',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 512,
    boxShadow: shadows.large
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: space(6), paddingBottom: space(4), gap: space(4) },
  header: { gap: space(2) },
  footer: { paddingHorizontal: space(6), paddingBottom: space(6), gap: space(2) }
}))
