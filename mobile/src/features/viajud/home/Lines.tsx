import type { ReactNode } from 'react'
import { View } from 'react-native'

import { space } from '@/theme'
import { Separator } from '@/ui/Card'
import { Lined } from '@/ui/rows'

/** Lines are the rows of a block that begin with a drawing: the line between two of them begins with their texts. */
export const Lines = ({ from, children }: { from: number; children: ReactNode }) => (
  <View>
    <Lined
      line={
        <View style={{ paddingLeft: from, paddingRight: space(4) }}>
          <Separator />
        </View>
      }
    >
      {children}
    </Lined>
  </View>
)
