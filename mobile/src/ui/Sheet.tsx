import { useEffect, useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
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

import { t } from '@/i18n'
import { createStyles, easing, radius, space } from '@/theme'
import { veil } from '@/theme/effects'
import { OverlayHost } from './overlay'
import { Text } from './Text'
import { Toaster } from './Toaster'

interface Props {
  visible: boolean
  onRequestClose: () => void
  onClosed: () => void
  title?: string
  description?: string
  children: ReactNode
  /** Always as tall as it can be, for lists with a search field. */
  tall?: boolean
}

const OPEN_MS = 300
const CLOSE_MS = 200
const CLOSE_VELOCITY = 800
const drawer = Easing.bezier(...easing.drawer)

/**
 * Sheet slides up from the bottom of the screen and follows the finger down to close, as iOS sheets do. It
 * takes the place of the web's menus, selects and popovers.
 */
export function Sheet({
  visible,
  onRequestClose,
  onClosed,
  title,
  description,
  children,
  tall
}: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const { height: screen } = useWindowDimensions()
  const reduceMotion = useReducedMotion()
  const [height, setHeight] = useState(0)
  const [gone, setGone] = useState(false)
  // 0 is open and 1 is below the screen.
  const closed = useSharedValue(1)

  useEffect(() => {
    if (!height && visible) return
    const duration = reduceMotion ? 0 : visible ? OPEN_MS : CLOSE_MS
    closed.set(
      withTiming(visible ? 0 : 1, { duration, easing: drawer }, (finished) => {
        if (finished && !visible) runOnJS(setGone)(true)
      })
    )
  }, [visible, height, reduceMotion, closed])

  const drag = Gesture.Pan()
    .activeOffsetY(8)
    .failOffsetY(-8)
    .onUpdate(({ translationY }) => {
      if (height) closed.set(Math.max(0, translationY / height))
    })
    .onEnd(({ translationY, velocityY }) => {
      if (velocityY > CLOSE_VELOCITY || translationY > height / 3) runOnJS(onRequestClose)()
      else closed.set(withTiming(0, { duration: CLOSE_MS, easing: drawer }))
    })

  const fade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, closed.get()) }))
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: closed.get() * (height || screen) }]
  }))
  const maxHeight = screen - insets.top - space(4)

  return (
    <Modal
      visible={!gone}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={onRequestClose}
      onDismiss={onClosed}
    >
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[styles.veil, fade]}>
          <Pressable
            style={styles.fill}
            onPress={onRequestClose}
            accessibilityRole="button"
            accessibilityLabel={t('globals.messages.close')}
          />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" style={styles.bottom} pointerEvents="box-none">
          <Animated.View
            style={[styles.sheet, { maxHeight }, tall && { height: maxHeight }, slide]}
            onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
            accessibilityViewIsModal
          >
            <GestureDetector gesture={drag}>
              <View collapsable={false} style={styles.top}>
                <View style={styles.grabber} />
                {title ? (
                  <View style={styles.header}>
                    <Text size="base" weight="semibold" align="center" accessibilityRole="header">
                      {title}
                    </Text>
                    {description ? (
                      <Text color="mutedForeground" align="center">
                        {description}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            <View
              style={[
                styles.content,
                tall && styles.fill,
                { paddingBottom: Math.max(insets.bottom, space(4)) }
              ]}
            >
              {children}
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
        <OverlayHost active={visible} />
        <Toaster inside />
      </GestureHandlerRootView>
    </Modal>
  )
}

const useStyles = createStyles((colors) => ({
  fill: { flex: 1 },
  veil: { ...StyleSheet.absoluteFill, backgroundColor: veil },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.popover,
    borderTopLeftRadius: radius.xl + space(2),
    borderTopRightRadius: radius.xl + space(2),
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  top: { paddingTop: space(2), paddingBottom: space(2) },
  grabber: {
    alignSelf: 'center',
    width: space(9),
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.input
  },
  header: { paddingTop: space(3), paddingHorizontal: space(6), gap: space(1) },
  content: { flexShrink: 1 }
}))
