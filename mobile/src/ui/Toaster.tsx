import { Platform, Pressable, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { FadeInUp, FadeOutUp, runOnJS } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FullWindowOverlay } from 'react-native-screens'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, radius, space, type ColorName } from '@/theme'
import { shadows } from '@/theme/effects'
import { Text } from './Text'
import { dismissToast, useToasts, type ToastItem, type ToastTone } from './toast'

const LOOK: Record<ToastTone, { icon: IconName; color: ColorName }> = {
  success: { icon: 'check-circle-rounded', color: 'success' },
  error: { icon: 'error-rounded', color: 'destructive' },
  warning: { icon: 'warning-rounded', color: 'warning' },
  info: { icon: 'info-rounded', color: 'link' }
}

const SWIPE = -20

/** Toaster shows the short notices at the top of the screen, over anything. */
export function Toaster() {
  const items = useToasts((state) => state.items)
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  if (!items.length) return null
  const list = (
    <View style={[styles.area, { top: insets.top + space(1) }]} pointerEvents="box-none">
      {items.map((item) => (
        <Toast key={item.id} {...item} />
      ))}
    </View>
  )
  // On iOS only a window of its own stays above a screen presented as a modal.
  return Platform.OS === 'ios' ? <FullWindowOverlay>{list}</FullWindowOverlay> : list
}

function Toast({ id, tone, text, action }: ToastItem) {
  const styles = useStyles()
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
        accessibilityLiveRegion="polite"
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
            hitSlop={12}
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
