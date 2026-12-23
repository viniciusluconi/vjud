import { Children, Fragment, type ReactNode } from 'react'
import { View } from 'react-native'

import { Separator } from '@/ui/Card'

/** Records are the parts of a block, one under the other with a line between them. */
export const Records = ({ gap, children }: { gap: number; children: ReactNode }) => (
  <View style={{ gap }}>
    {Children.toArray(children).map((record, index) => (
      <Fragment key={index}>
        {index ? <Separator /> : null}
        {record}
      </Fragment>
    ))}
  </View>
)
