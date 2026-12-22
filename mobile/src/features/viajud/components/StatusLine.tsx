import type { ReactNode } from 'react'
import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import type { Status } from '../status'

/** StatusLine says how current what is on the screen is, and what comes next beside it when it fits. */
export function StatusLine({
  text,
  busy,
  color,
  more,
  children
}: Status & { children?: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={styles.status}>
      <View style={styles.now}>
        {busy ? <Spinner /> : null}
        <Text color={color ?? 'mutedForeground'} style={styles.shrink}>
          {text}
        </Text>
      </View>
      {more ? <Text color="mutedForeground">{more}</Text> : null}
      {children}
    </View>
  )
}

const useStyles = createStyles(() => ({
  status: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(4),
    rowGap: space(1)
  },
  now: { flexDirection: 'row', alignItems: 'center', gap: space(1.5), flexShrink: 1 },
  shrink: { flexShrink: 1 }
}))
