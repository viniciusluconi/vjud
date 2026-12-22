import type { Stack } from 'expo-router'
import type { ComponentProps } from 'react'

import { useTheme } from '@/theme'

type ScreenOptions = ComponentProps<typeof Stack.Screen>['options']

/** useScreenOptions is what every stack of screens has in common. */
export function useScreenOptions() {
  const { scheme, colors } = useTheme()
  return {
    headerShown: false,
    contentStyle: { backgroundColor: colors.card },
    // Inside a navigator each screen answers for the iPhone's status bar.
    statusBarStyle: scheme === 'dark' ? 'light' : 'dark'
  } as const
}

/** A form, over the screen that opened it. */
export const sheet: ScreenOptions = { presentation: 'modal' }
/** The review of an order to a court: no gesture closes it by accident, and none sends it. */
export const order: ScreenOptions = { presentation: 'fullScreenModal', gestureEnabled: false }
/** A file over the whole screen. */
export const viewer: ScreenOptions = { presentation: 'fullScreenModal', gestureEnabled: false }
