import type { ReactNode } from 'react'
import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { SectionLabel } from '@/ui/rows'

/** Section is a part of the day: its name over a block, with something beside it at the end of the line. */
export function Section({
  title,
  aside,
  children
}: {
  title: string
  aside?: ReactNode
  children: ReactNode
}) {
  const styles = useStyles()
  return (
    <View>
      <View style={styles.head}>
        <SectionLabel style={styles.title}>{title}</SectionLabel>
        {aside ? <View style={styles.aside}>{aside}</View> : null}
      </View>
      {children}
    </View>
  )
}

const useStyles = createStyles(() => ({
  // With large letters, what is beside the name goes under it.
  head: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    minHeight: 20,
    marginBottom: space(2)
  },
  title: { flexShrink: 1, paddingBottom: 0 },
  // It may be taller than the line of the name, and takes no more room for it.
  aside: { marginLeft: 'auto', marginVertical: -space(2) }
}))
