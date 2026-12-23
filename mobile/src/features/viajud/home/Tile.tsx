import { View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, greyFill, useTheme, type ColorName } from '@/theme'

/** The iPhone's own size for it. */
export const TILE = 29

/** Tile is a symbol over a colour, as in the iPhone's Settings. Without a colour it is grey: nothing is there. */
export function Tile({ icon, color }: { icon: IconName; color?: ColorName }) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View style={[styles.tile, color && { backgroundColor: colors[color] }]}>
      <Icon name={icon} size={17} color={color ? 'primaryForeground' : 'mutedForeground'} />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  tile: {
    width: TILE,
    height: TILE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: greyFill(colors)
  }
}))
