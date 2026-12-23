import { useEffect } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, { FadeInUp, FadeOutUp, runOnJS } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { useLock } from '@/session/lock'
import { createStyles, radius, space, type ColorName } from '@/theme'
import { shadows } from '@/theme/effects'
import { useAnnounce } from './announce'
import { Text } from './Text'
import { dismissToast, useToasts, type ToastItem, type ToastTone } from './toast'

const LOOK: Record<ToastTone, { icon: IconName; color: ColorName }> = {
  success: { icon: 'check-circle-rounded', color: 'success' },
  error: { icon: 'error-rounded', color: 'destructive' },
  warning: { icon: 'warning-rounded', color: 'warning' },
  info: { icon: 'info-rounded', color: 'link' }
}

const SWIPE = -20

/**
 * Toaster shows the short notices at the top of the screen, over anything but the lock: what arrives behind it waits.
 * On iOS it has a window of its own; on the others, each sheet and dialog repeats it `inside`, where it would be
 * covered.
 */
export function Toaster({ inside }: { inside?: boolean }) {
  const items = useToasts((state) => state.items)
  const locked = useLock((state) => state.locked)
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const ownWindow = Platform.OS === 'ios'
  if (!items.length || locked || (inside && ownWindow)) return null
  const list = (
    <View style={[styles.area, { top: insets.top + space(1) }]} pointerEvents="box-none">
      {items.map((item) => (
        <Toast key={item.id} {...item} />
      ))}
    </View>
  )
  if (!ownWindow) return list
  return (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal={false}>
      <GestureHandlerRootView style={styles.window} pointerEvents="box-none">
        {list}
      </GestureHandlerRootView>
    </FullWindowOverlay>
  )
}

function Toast({ id, tone, text, action, lifetime }: ToastItem) {
  const styles = useStyles()
  useAnnounce(text)
  useEffect(() => {
    const timer = setTimeout(() => dismissToast(id), lifetime)
    return () => clearTimeout(timer)
  }, [id, lifetime])
  const look = LOOK[tone]
  const swipe = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onEnd(({ translationY }) => {
      if (translationY < SWIPE) runOnJS(dismissToast)(id)
    })
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View
        entering={FadeInUp.duration(300)}
        exiting={FadeOutUp.duration(200)}
        style={styles.toast}
        accessibilityRole="alert"
      >
        <Icon name={look.icon} size={20} color={look.color} />
        <Text size="13" weight="medium" color="popoverForeground" style={styles.text}>
          {text}
        </Text>
        {action ? (
          <Pressable
            onPress={() => {
              dismissToast(id)
              action.onPress()
            }}
            hitSlop={10}
            accessibilityRole="button"
            style={styles.action}
          >
            <Text size="xs" weight="medium" color="background">
              {action.label}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => dismissToast(id)}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel={t('globals.messages.close')}
          >
            <Icon name="close-rounded" size={16} color="mutedForeground" />
          </Pressable>
        )}
      </Animated.View>
    </GestureDetector>
  )
}

const useStyles = createStyles((colors) => ({
  window: { flex: 1 },
  area: { position: 'absolute', left: space(4), right: space(4), gap: space(2) },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    minHeight: 52,
    paddingHorizontal: space(3.5),
    paddingVertical: space(3),
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.popover,
    boxShadow: shadows.large
  },
  text: { flex: 1 },
  action: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: space(2.5),
    borderRadius: 6,
    backgroundColor: colors.foreground
  }
}))
