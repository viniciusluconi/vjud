import { ActivityIndicator, View } from 'react-native'

import { t } from '@/i18n'
import { createStyles, space, useTheme, type ColorName } from '@/theme'
import { useArea } from './area'
import { Text } from './Text'

// The size of the iPhone's own.
const OWN = 20

/** Spinner is the iPhone's own mark that something is going on, inside buttons, badges and rows. */
export function Spinner({ size = 16, color = 'primary' }: { size?: number; color?: ColorName }) {
  const { colors } = useTheme()
  return (
    <ActivityIndicator
      color={colors[color]}
      style={{ width: size, height: size, transform: [{ scale: size / OWN }] }}
    />
  )
}

/** Loading fills the screen's place while there is nothing to show yet. */
export function Loading({ text }: { text?: string }) {
  const styles = useStyles()
  const { top, bottom } = useArea()
  return (
    <View
      style={[styles.loading, { paddingTop: top + space(6), paddingBottom: bottom + space(6) }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={text ?? t('globals.terms.loading')}
    >
      <Spinner size={OWN} color="mutedForeground" />
      {text ? <Text color="mutedForeground">{text}</Text> : null}
    </View>
  )
}

const useStyles = createStyles(() => ({
  loading: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
    minHeight: space(40),
    paddingHorizontal: space(6)
  }
}))
