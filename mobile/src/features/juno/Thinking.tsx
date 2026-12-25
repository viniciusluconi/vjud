import { useEffect, useState } from 'react'
import { View } from 'react-native'
import Animated from 'react-native-reanimated'

import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { useAnnounce } from '@/ui/announce'
import { Text } from '@/ui/Text'
import { usePulse } from '@/ui/usePulse'
import { Dots } from '../atendimento/conversa/TypingBubble'

const NAMED_AFTER_MS = 500

/**
 * Thinking is in the place of what Juno has not written yet: three dots, joined after a moment by what is being done.
 * Without a label there are only the dots, under an answer that is being written.
 */
export function Thinking({ label }: { label: string }) {
  const styles = useStyles()
  const [named, setNamed] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setNamed(true), NAMED_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  const light = usePulse(1, 0.4)
  useAnnounce(named && label)
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label || t('juno.thinking')}
      style={styles.thinking}
    >
      {named && label ? (
        <Animated.View style={light}>
          <Text>{label}</Text>
        </Animated.View>
      ) : null}
      <View style={styles.dots}>
        <Dots size={6} />
      </View>
    </View>
  )
}

const useStyles = createStyles(() => ({
  thinking: { gap: space(1) },
  // As tall as a line of text.
  dots: { flexDirection: 'row', alignItems: 'center', gap: space(1), height: 22 }
}))
