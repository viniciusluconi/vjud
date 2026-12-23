import type { ReactNode } from 'react'
import { View } from 'react-native'

import { Separator } from '@/ui/Card'
import { Lined } from '@/ui/rows'

/** Records are the parts of a block, one under the other with a line between them. */
export const Records = ({ gap, children }: { gap: number; children: ReactNode }) => (
  <View style={{ gap }}>
    <Lined line={<Separator />}>{children}</Lined>
  </View>
)
