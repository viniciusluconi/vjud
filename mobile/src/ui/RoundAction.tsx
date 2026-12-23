import { Pressable, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, space } from '@/theme'
import { touched } from './anchor'
import { Glass, hasGlass } from './Glass'
import { Spinner } from './Spinner'
import { Text } from './Text'

const SIZE = 60

/** RoundAction is one of the round buttons under a contact's name, with its label below. */
export function RoundAction({
  icon,
  label,
  loading,
  disabled,
  onPress
}: {
  icon: IconName
  label: string
  loading?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  const inactive = disabled || loading
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress()
      }}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inactive), busy: Boolean(loading) }}
      style={({ pressed }) => [styles.action, pressed && !hasGlass && styles.disabled]}
    >
      <Glass interactive={!inactive} style={styles.circle}>
        <View style={disabled && styles.disabled}>
          {loading ? <Spinner size={22} color="foreground" /> : <Icon name={icon} size={24} />}
        </View>
      </Glass>
      <Text size="xs" align="center" numberOfLines={1} style={disabled && styles.disabled}>
        {label}
      </Text>
    </Pressable>
  )
}

const useStyles = createStyles(() => ({
  action: { alignItems: 'center', gap: space(2), minWidth: 84 },
  circle: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 }
}))
