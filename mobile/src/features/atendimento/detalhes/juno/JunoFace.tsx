import { View } from 'react-native'

import { decorative } from '@/icons/Icon'
import { createStyles } from '@/theme'
import { JunoIcon } from './JunoIcon'

/** JunoFace is her photo. */
export function JunoFace({ size }: { size: number }) {
  const styles = useStyles()
  return (
    <View
      style={[styles.face, { width: size, height: size, borderRadius: size / 2 }]}
      {...decorative}
    >
      <JunoIcon size={(size * 2) / 3} />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  face: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tonal
  }
}))
