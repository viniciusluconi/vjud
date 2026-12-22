import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { createStyles, radius, space } from '@/theme'
import { Text } from '@/ui/Text'
import { openCase } from '../actions'

/** CaseLine is a case in a card of the home: its number and what it is about, each with something beside it. */
export function CaseLine({
  id,
  number,
  text,
  aside,
  asideBelow
}: {
  id: number
  number: string
  text: string
  /** Beside the number. */
  aside: ReactNode
  /** Beside the text. */
  asideBelow: ReactNode
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => openCase(id)}
      accessibilityRole="button"
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      <View style={styles.row}>
        <Text weight="medium" tabular style={styles.main}>
          {number}
        </Text>
        {aside}
      </View>
      <View style={styles.row}>
        <Text size="xs" color="mutedForeground" numberOfLines={2} style={styles.main}>
          {text}
        </Text>
        {asideBelow}
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  line: {
    marginHorizontal: -space(2),
    padding: space(2),
    borderRadius: radius.xl,
    borderCurve: 'continuous'
  },
  pressed: { backgroundColor: colors.chatHover },
  row: { flexDirection: 'row', gap: space(3) },
  main: { flex: 1 }
}))
