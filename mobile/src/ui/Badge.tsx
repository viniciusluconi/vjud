import { View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, space, withAlpha, type ColorName } from '@/theme'
import { fixedColors, shadows } from '@/theme/effects'
import { Text } from './Text'

export type BadgeVariant = 'default' | 'secondary' | 'destructive' | 'success' | 'outline'

const FOREGROUND: Record<BadgeVariant, ColorName> = {
  default: 'primaryForeground',
  secondary: 'secondaryForeground',
  destructive: 'destructiveForeground',
  success: 'success',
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

/** CountBadge is the number beside a menu entry, such as a court's notices. */
export function CountBadge({ count, label }: { count: number; label?: string }) {
  const styles = useStyles()
  if (!count) return null
  return (
    <View style={styles.count} accessible accessibilityLabel={label}>
      <Text size="xs" weight="medium" tabular>
        {countText(count)}
      </Text>
    </View>
  )
}

/** UnreadBadge is WhatsApp's green count of messages not read yet. */
export function UnreadBadge({ count }: { count: number }) {
  const styles = useStyles()
  if (!count) return null
  return (
    <View style={styles.unread}>
      <Text size="xs" weight="semibold" tabular style={styles.unreadText}>
        {countText(count)}
      </Text>
    </View>
  )
}

const useStyles = createStyles((colors, theme) => ({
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
  default: { backgroundColor: colors.primary, boxShadow: shadows.small },
  secondary: { backgroundColor: colors.secondary },
  destructive: { backgroundColor: colors.destructive, boxShadow: shadows.small },
  success: {
    backgroundColor: withAlpha(colors.success, 0.1),
    borderColor: withAlpha(colors.success, 0.3)
  },
  outline: { borderColor: colors.border },
  count: {
    minHeight: 18,
    minWidth: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background
  },
  unread: {
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(1.5),
    borderRadius: 999,
    backgroundColor: colors.success
  },
  // White, as in the web, except over the light green of the dark theme, where it could not be read.
  unreadText: { color: theme.scheme === 'dark' ? colors.successForeground : fixedColors.white }
}))
