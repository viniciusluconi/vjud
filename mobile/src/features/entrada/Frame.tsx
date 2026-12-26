import { useEffect, useRef, type ReactNode } from 'react'
import { AccessibilityInfo, Linking, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming
} from 'react-native-reanimated'

import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { Footer, Screen } from '@/ui/Screen'
import { KeyboardAwareScrollView } from '@/ui/scroll'
import { Text } from '@/ui/Text'
import { AppMark } from './AppMark'

interface Props {
  title: string
  subtitle?: string
  /** It was opened from another one, and goes back to it. */
  leaves?: boolean
  error?: string
  /** Changes at each failure, so the fields shake even when the text is the same. */
  attempts?: number
  /** What there is to fill in. */
  children?: ReactNode
  /** Under the error, such as the other ways to enter. */
  after?: ReactNode
  /** The main thing to do. It stays over the keyboard. */
  action?: ReactNode
  /** At the end of the page. */
  footer?: ReactNode
}

const SHAKE = [5, -5, 5, -5, 0]
const MARK = 56
/** The site of LibreDesk, which VJud is made from. */
const MAKER = 'https://libredesk.io/'

/** Frame is what the screens before the entrance have in common. What is in it shakes when something is wrong. */
export function Frame({
  title,
  subtitle,
  leaves,
  error,
  attempts = 0,
  children,
  after,
  action,
  footer
}: Props) {
  const styles = useStyles()
  const reduceMotion = useReducedMotion()
  const offset = useSharedValue(0)
  const seen = useRef(attempts)

  useEffect(() => {
    if (error) AccessibilityInfo.announceForAccessibility(error)
  }, [attempts, error])

  useEffect(() => {
    if (seen.current === attempts) return
    seen.current = attempts
    haptics.error()
    if (!reduceMotion) {
      offset.set(withSequence(...SHAKE.map((x) => withTiming(x, { duration: 100 }))))
    }
  }, [attempts, offset, reduceMotion])

  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }))

  return (
    <Screen
      header={
        leaves ? (
          <Header leave="back" title="" />
        ) : (
          <Header title={<AppMark size={MARK} style={styles.mark} />} />
        )
      }
      footer={action ? <Footer>{action}</Footer> : undefined}
    >
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={styles.page}
      >
        <View style={styles.heading}>
          <Text size="3xl" weight="bold" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text size="base" color="mutedForeground">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Animated.View style={[styles.content, shake]}>
          {children}
          {error ? (
            <NoteBox tone="error">
              <Text>{error}</Text>
            </NoteBox>
          ) : null}
          {after}
        </Animated.View>
        <View style={styles.end}>
          {footer}
          <Text
            size="xs"
            color="mutedForeground"
            align="center"
            accessibilityRole="link"
            onPress={() => void Linking.openURL(MAKER)}
          >
            {t('helpCenter.poweredBy')} libredesk
          </Text>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  )
}

const useStyles = createStyles(() => ({
  // As tall as the buttons of a bar. The drawing has a margin of its own, and begins where the title does.
  mark: { margin: -space(1.5), marginLeft: -space(4.5) },
  page: {
    flexGrow: 1,
    gap: space(6),
    paddingHorizontal: space(4),
    paddingTop: space(2),
    paddingBottom: space(4)
  },
  heading: { gap: space(1) },
  content: { gap: space(6) },
  end: { marginTop: 'auto', alignItems: 'center', gap: space(3) }
}))
