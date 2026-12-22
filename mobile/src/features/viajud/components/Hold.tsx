import type { ComponentProps } from 'react'
import { View } from 'react-native'

const always = () => true

/** Hold keeps a touch on a disabled button from reaching the card under it, which would open the case. */
export const Hold = (props: ComponentProps<typeof View>) => (
  <View {...props} onStartShouldSetResponder={always} />
)
