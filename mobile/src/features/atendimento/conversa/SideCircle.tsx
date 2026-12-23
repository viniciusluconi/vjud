import { View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'

/** SideCircle is the grey circle beside a bubble: the arrow to answer or to forward it. */
export function SideCircle({ icon }: { icon: IconName }) {
  const styles = useStyles()
  return (
    <View style={styles.circle}>
      <Icon name={icon} size={18} tint={fixedColors.white} />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  circle: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: withAlpha(colors.mutedForeground, 0.45)
  }
}))
