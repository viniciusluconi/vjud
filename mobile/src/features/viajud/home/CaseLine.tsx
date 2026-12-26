import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { createStyles, greyFill, space, type TextColor } from '@/theme'
import { Text } from '@/ui/Text'
import { openCase } from '../actions'

/** Between what is before the number and the number. */
export const CASE_LINE_GAP = space(3)

/** CaseLine is a case in a list of the home: its number and, under it, what matters about it before what it is about. */
export function CaseLine({
  id,
  number,
  lead,
  color,
  text,
  leading,
  aside,
  label
}: {
  id: number
  number: string
  lead: string
  /** Of `lead`. */
  color: TextColor
  text: string
  leading?: ReactNode
  /** Beside the number, in muted text. */
  aside?: string
  /** All of it, for who does not see the screen. */
  label: string
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => openCase(id)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      {leading}
      <View style={styles.about}>
        <View style={styles.head}>
          <Text
            weight="semibold"
            tabular
            numberOfLines={1}
            adjustsFontSizeToFit
            style={styles.number}
          >
            {number}
          </Text>
          {aside ? (
            <Text size="xs" color="mutedForeground">
              {aside}
            </Text>
          ) : null}
        </View>
        <Text size="xs" color="mutedForeground" numberOfLines={3}>
          <Text size="xs" weight="semibold" color={color}>
            {lead}
          </Text>
          {` · ${text}`}
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CASE_LINE_GAP,
    minHeight: 60,
    paddingHorizontal: space(4),
    paddingVertical: space(3)
  },
  pressed: { backgroundColor: greyFill(colors) },
  about: { flex: 1, minWidth: 0, gap: 2 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space(2) },
  number: { flexGrow: 1, flexShrink: 1, minWidth: 0 }
}))
