import { createContext, use } from 'react'
import { View } from 'react-native'

import { createStyles, useTheme, withAlpha } from '@/theme'
import { shadows } from '@/theme/effects'
import type { GlassProps } from './Glass'

// Close to Liquid Glass, for the preview used while developing.

export const hasGlass = true

export const OnGlass = createContext(false)

/** Whether it is on a block of a page. There a button without a colour of its own is painted, as in the iPhone's Settings. */
export const OnBlock = createContext(false)

export const useGlass = () => !use(OnGlass)

export function Glass({ tint, interactive: _, style, ...props }: GlassProps) {
  const styles = useStyles()
  const { colors } = useTheme()
  return (
    <View
      {...props}
      style={[styles.glass, tint && { backgroundColor: withAlpha(colors[tint], 0.92) }, style]}
    />
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  glass: {
    borderRadius: 999,
    backgroundColor: withAlpha(colors.popover, scheme === 'dark' ? 0.72 : 0.7),
    backdropFilter: 'blur(14px) saturate(180%)',
    boxShadow: `inset 0 0 0 0.5px ${withAlpha(colors.foreground, 0.12)}, ${shadows.menu}`
  }
}))
