import { Children, Fragment, type ReactNode } from 'react'
import { View } from 'react-native'

import { createStyles, space } from '@/theme'
import { Separator } from '@/ui/Card'

/** Records are the entries of a card, one under the other with a line between them. */
export function Records({ gap, children }: { gap: number; children: ReactNode }) {
  const styles = useStyles()
  return (
    <View style={[styles.records, { gap }]}>
      {Children.toArray(children).map((record, index) => (
        <Fragment key={index}>
          {index ? <Separator soft /> : null}
          {record}
        </Fragment>
      ))}
    </View>
  )
}

const useStyles = createStyles(() => ({ records: { paddingTop: space(1) } }))
