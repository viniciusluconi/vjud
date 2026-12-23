import { use } from 'react'
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'

import { createStyles, withAlpha } from '@/theme'
import { shadows } from '@/theme/effects'
import { Glass, OnGlass } from '@/ui/Glass'

/** Floating is what stays over what is being written, of glass. In a sheet, which may be glass itself, it is painted. */
export function Floating({ style, ...props }: ViewProps & { style?: StyleProp<ViewStyle> }) {
  const styles = useStyles()
  return use(OnGlass) ? (
    <View {...props} style={[styles.painted, style]} />
  ) : (
    <Glass {...props} style={style} />
  )
}

const useStyles = createStyles((colors) => ({
  painted: {
    borderRadius: 999,
    borderCurve: 'continuous',
    borderWidth: 0.5,
    borderColor: withAlpha(colors.foreground, 0.12),
    backgroundColor: colors.popover,
    boxShadow: shadows.menu
  }
}))
