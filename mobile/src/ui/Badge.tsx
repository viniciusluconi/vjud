import { useWindowDimensions, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, space, type TextColor } from '@/theme'
import { MAX_FONT_SCALE, Text } from './Text'

export type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'success' | 'outline'

const FOREGROUND: Record<BadgeVariant, TextColor> = {
  default: 'primaryForeground',
  secondary: 'secondaryForeground',
  destructive: 'destructiveForeground',
  success: 'successText',
  outline: 'foreground'
}

export function Badge({
  label,
  variant = 'default',
  icon,
  small
}: {
  label: string
  variant?: BadgeVariant
  icon?: IconName
  /** Beside a name in a list. */
  small?: boolean
}) {
  const styles = useStyles()
  return (
    <View style={[styles.badge, styles[variant], small && styles.small]}>
      {icon ? <Icon name={icon} size={12} color={FOREGROUND[variant]} /> : null}
      <Text size="xs" weight="semibold" color={FOREGROUND[variant]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

export const countText = (count: number) => (count > 99 ? '99+' : String(count))

/** UnreadBadge is WhatsApp's green count of messages not read yet. */
export function UnreadBadge({ count }: { count: number }) {
  const styles = useStyles()
  const { fontScale } = useWindowDimensions()
  if (!count) return null
  // Round with one digit, whatever the size of the text.
  const size = 18 * Math.min(fontScale, MAX_FONT_SCALE)
  return (
    <View style={[styles.unread, { minWidth: size, minHeight: size }]}>
      <Text size="xs" weight="semibold" color="successForeground" tabular>
        {countText(count)}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space(1),
    minHeight: 22,
    paddingHorizontal: space(2.5),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  small: { minHeight: 18, paddingHorizontal: space(1.5) },
  default: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.secondary },
  destructive: { backgroundColor: colors.destructive },
  success: { backgroundColor: colors.successSoft },
  outline: { borderColor: colors.border },
  unread: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1),
    borderRadius: 999,
    backgroundColor: colors.success
  }
}))
