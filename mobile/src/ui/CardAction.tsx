import { Pressable, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, greyFill, space } from '@/theme'
import { touched } from './anchor'
import { Spinner } from './Spinner'
import { Text } from './Text'

/** CardAction is one of the blocks under a contact's name, side by side: an icon over what it does. */
export function CardAction({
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
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.content, disabled && styles.disabled]}>
        {loading ? <Spinner size={22} color="foreground" /> : <Icon name={icon} size={24} />}
        <Text align="center" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  card: {
    flex: 1,
    minHeight: 73,
    justifyContent: 'center',
    paddingHorizontal: space(1),
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  },
  content: { alignItems: 'center', gap: 6 },
  pressed: { backgroundColor: greyFill(colors) },
  disabled: { opacity: 0.4 }
}))
