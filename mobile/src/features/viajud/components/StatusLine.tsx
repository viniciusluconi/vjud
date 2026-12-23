import type { ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'

import { createStyles, space } from '@/theme'
import { NoteBox } from '@/ui/Card'
import { Spinner } from '@/ui/Spinner'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import type { Status } from '../status'

/** The height of a line of its text. */
const LINE = 18

/**
 * StatusLine says how current what is on the screen is, and what comes next beside it when it fits. What is wrong
 * comes in a block of its own.
 */
export function StatusLine({
  text,
  busy,
  color,
  more,
  children
}: Status & { children?: ReactNode }) {
  const styles = useStyles()
  const { fontScale } = useWindowDimensions()
  if (color) {
    return (
      <NoteBox tone={color === 'destructive' ? 'error' : 'warning'}>
        <Text>{text}</Text>
        {more ? (
          <Text size="xs" color="mutedForeground">
            {more}
          </Text>
        ) : null}
        {children}
      </NoteBox>
    )
  }
  return (
    <View style={styles.status}>
      <View style={styles.now}>
        {busy ? (
          <View style={[styles.spinner, { height: LINE * Math.min(fontScale, MAX_FONT_SCALE) }]}>
            <Spinner size={14} color="mutedForeground" />
          </View>
        ) : null}
        <Text size="xs" color="mutedForeground" style={styles.shrink}>
          {text}
        </Text>
      </View>
      {more ? (
        <Text size="xs" color="mutedForeground">
          {more}
        </Text>
      ) : null}
      {children}
    </View>
  )
}

const useStyles = createStyles(() => ({
  status: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space(4) },
  now: { flexDirection: 'row', gap: space(1.5), flexShrink: 1 },
  // In the middle of the first line, at any text size.
  spinner: { justifyContent: 'center' },
  shrink: { flexShrink: 1 }
}))
