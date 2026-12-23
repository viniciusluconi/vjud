import { View } from 'react-native'

import { decorative } from '@/icons/Icon'
import { createStyles, withAlpha } from '@/theme'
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
    backgroundImage: `linear-gradient(135deg, ${withAlpha(colors.primary, 0.22)}, ${withAlpha(colors.success, 0.12)})`
  }
}))
