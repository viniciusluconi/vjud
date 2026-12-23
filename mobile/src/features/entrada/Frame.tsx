import { useEffect, useRef, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Linking,
  Pressable,
  View,
  type StyleProp,
  type ViewStyle
} from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Screen } from '@/ui/Screen'
import { Text } from '@/ui/Text'

interface Props {
  title: string
  subtitle?: string
  error?: string
  /** Changes at each failure, so the card shakes even when the text is the same. */
  attempts?: number
  children: ReactNode
  /** Under the error, as the way back. */
  after?: ReactNode
  footer?: ReactNode
}

const SHAKE = [5, -5, 5, -5, 0]
/** The site of LibreDesk, which Vjud is made from. */
const MAKER = 'https://libredesk.io/'

/** Frame is the web's sign-in card: centred, near the top, and it shakes when something is wrong. */
export function Frame({ title, subtitle, error, attempts = 0, children, after, footer }: Props) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const reduceMotion = useReducedMotion()
  const offset = useSharedValue(0)
  const seen = useRef(attempts)

  useEffect(() => {
    if (error) AccessibilityInfo.announceForAccessibility(error)
  }, [attempts, error])

  useEffect(() => {
    if (seen.current === attempts) return
    seen.current = attempts
    if (!reduceMotion) {
      offset.set(withSequence(...SHAKE.map((x) => withTiming(x, { duration: 100 }))))
    }
  }, [attempts, offset, reduceMotion])

  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }))

  return (
    <Screen background="secondary">
      <KeyboardAwareScrollView
        bottomOffset={space(6)}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.page,
          { paddingTop: insets.top + space(20), paddingBottom: insets.bottom + space(6) }
        ]}
      >
        <Animated.View style={[styles.card, shake]}>
          <View style={styles.header}>
            <Text size="2xl" weight="semibold" align="center" accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text color="mutedForeground" align="center">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {children}
          {error ? (
            <View style={styles.error} accessibilityRole="alert">
              <Icon name="warning-outline-rounded" size={16} color="destructive" />
              <View style={styles.errorText}>
                <Text weight="medium" color="destructive">
                  {t('globals.terms.error')}
                </Text>
                <Text color="destructive">{error}</Text>
              </View>
            </View>
          ) : null}
          {after}
        </Animated.View>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
        <Text
          size="xs"
          color="mutedForeground"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(MAKER)}
          style={styles.maker}
        >
          {t('helpCenter.poweredBy')} libredesk
        </Text>
      </KeyboardAwareScrollView>
    </Screen>
  )
}

/** FrameLink is a plain link of the sign-in screens. */
export function FrameLink({
  label,
  onPress,
  style
}: {
  label: string
  onPress: () => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" style={style}>
      <Text color="mutedForeground">{label}</Text>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  page: { flexGrow: 1, alignItems: 'center', paddingHorizontal: space(4) },
  card: {
    width: '100%',
    maxWidth: 384,
    gap: space(5),
    padding: space(6),
    borderRadius: radius.xl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  },
  header: { gap: space(1) },
  error: {
    flexDirection: 'row',
    gap: space(3),
    padding: space(3),
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: withAlpha(colors.destructive, 0.2),
    backgroundColor: withAlpha(colors.destructive, 0.1)
  },
  errorText: { flex: 1, gap: space(1) },
  footer: { alignItems: 'center', gap: space(3), paddingTop: space(4) },
  maker: { marginTop: 'auto', paddingTop: space(10) }
}))
