import { useEffect } from 'react'
import { AccessibilityInfo } from 'react-native'

/**
 * useAnnounce says a text to who does not see the screen, each time it changes. The iPhone has no live regions, which
 * is how Android does it by itself.
 */
export function useAnnounce(text: string | false | null | undefined) {
  useEffect(() => {
    if (text) AccessibilityInfo.announceForAccessibility(text)
  }, [text])
}
