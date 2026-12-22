import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

const play = (effect: () => Promise<void>) => {
  if (Platform.OS === 'ios') void effect().catch(() => undefined)
}

/** Discreet feedback: a light touch for a choice, and a different one for how an action ended. */
export const haptics = {
  selection: () => play(() => Haptics.selectionAsync()),
  light: () => play(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => play(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error))
}
