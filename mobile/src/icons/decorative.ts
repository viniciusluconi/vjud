import { Platform } from 'react-native'

/** What keeps a drawing out of VoiceOver, which reads the text beside it. */
export const decorative = Platform.select({
  web: { 'aria-hidden': true },
  default: { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' }
} as const)
