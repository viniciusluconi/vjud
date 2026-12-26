import { useEffect, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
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
import { shadows } from '@/theme/effects'
import { Button, type ButtonVariant } from './Button'
import { OnGlass } from './Glass'
import { ModalFrame } from './ModalFrame'
import { Text } from './Text'

interface ContentProps {
  visible: boolean
  onRequestClose: () => void
  title: string
  description?: string
  children?: ReactNode
  /** The button that goes ahead. */
  action: { label: string; variant?: ButtonVariant; disabled?: boolean; onPress: () => void }
  cancel: { label: string; onPress: () => void }
}

const OPEN_MS = 200
const CLOSE_MS = 100
const ease = Easing.bezier(...easing.out)

/** Dialog is a question that the iPhone's own alert cannot ask, such as one with a field, drawn as it draws them. */
export const Dialog = ({ onClosed, ...props }: ContentProps & { onClosed: () => void }) => (
  <ModalFrame active={props.visible} onRequestClose={props.onRequestClose} onClosed={onClosed}>
    {(onGone) => <Content {...props} onGone={onGone} />}
  </ModalFrame>
)

function Content({
  visible,
  onRequestClose,
  onGone,
  title,
  description,
  children,
  action,
  cancel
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
    transform: reduceMotion ? [] : [{ scale: 1.08 - 0.08 * shown.get() }]
  }))

  return (
    <OnGlass value>
      <Animated.View style={[styles.veil, fade]} />
      <KeyboardAvoidingView
        behavior="padding"
        style={[
          styles.center,
          { paddingTop: insets.top + space(4), paddingBottom: insets.bottom + space(4) }
        ]}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[styles.box, box]}
          accessibilityViewIsModal
          onAccessibilityEscape={onRequestClose}
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            alwaysBounceVertical={false}
          >
            <View style={styles.header}>
              <Text size="base" weight="semibold" accessibilityRole="header">
                {title}
              </Text>
              {description ? <Text color="mutedForeground">{description}</Text> : null}
            </View>
            {children}
          </ScrollView>
          {/* The one that goes ahead at the right, or on top when both do not fit in a line. */}
          <View style={styles.footer}>
            <Button {...action} style={styles.button} />
            <Button {...cancel} variant="secondary" style={styles.button} />
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </OnGlass>
  )
}

const useStyles = createStyles((colors) => ({
  veil: { ...StyleSheet.absoluteFill, backgroundColor: colors.dimmer },
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: space(4) },
  box: {
    flexShrink: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 320,
    backgroundColor: colors.popover,
    borderRadius: 34,
    borderCurve: 'continuous',
    boxShadow: shadows.large
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: {
    paddingTop: space(5.5),
    paddingHorizontal: space(6),
    paddingBottom: space(4),
    gap: space(4)
  },
  header: { gap: space(1.5) },
  footer: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: space(2),
    paddingHorizontal: space(3.5),
    paddingBottom: space(3.5)
  },
  button: { flexGrow: 1, minWidth: 124 }
}))
