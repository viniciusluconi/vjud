import type { ReactNode } from 'react'
import { View } from 'react-native'

import { createStyles, radius, space, withAlpha } from '@/theme'
import { Icon } from '@/icons/Icon'
import { Text } from '@/ui/Text'

/** What sets a row apart from the others at the moment. */
export type RowState = 'plain' | 'open' | 'selected' | 'pressed'

interface Props {
  photo: ReactNode
  name: string
  time?: string
  unread: boolean
  subject?: string | null
  preview: ReactNode
  /** The last message was written by the team. */
  answered: boolean
  /** The small signs at the end of the second line. */
  marks: ReactNode
  state?: RowState
}

/** RowLayout is a row of the list as WhatsApp draws it: photo, name and time over the last message. */
export function RowLayout({
  photo,
  name,
  time,
  unread,
  subject,
  preview,
  answered,
  marks,
  state = 'plain'
}: Props) {
  const styles = useStyles()
  return (
    <View style={[styles.row, styles[state]]}>
      {photo}
      <View style={styles.text}>
        <View style={styles.first}>
          <Text size="base" numberOfLines={1} style={styles.name}>
            {name}
          </Text>
          {time ? (
            <Text
              size="xs"
              tabular
              weight={unread ? 'medium' : 'normal'}
              color={unread ? 'success' : 'mutedForeground'}
            >
              {time}
            </Text>
          ) : null}
        </View>
        {subject ? (
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {subject}
          </Text>
        ) : null}
        <View style={styles.second}>
          <View style={styles.preview}>
            {answered ? (
              <Icon name="reply-outline-rounded" size={14} color="mutedForeground" />
            ) : null}
            <Text color="mutedForeground" numberOfLines={1} style={styles.fill}>
              {preview}
            </Text>
          </View>
          {marks}
        </View>
      </View>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    minHeight: 72,
    marginHorizontal: space(2),
    paddingLeft: 13,
    paddingRight: space(4),
    paddingVertical: space(1),
    borderRadius: radius.lg,
    borderCurve: 'continuous'
  },
  plain: {},
  open: { backgroundColor: colors.chatSelected },
  selected: { backgroundColor: withAlpha(colors.primary, 0.05) },
  pressed: { backgroundColor: colors.chatHover },
  text: { flex: 1, minWidth: 0 },
  first: { flexDirection: 'row', alignItems: 'baseline', gap: space(2) },
  name: { flex: 1, lineHeight: 22 },
  second: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  preview: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space(0.5) },
  fill: { flex: 1 }
}))
