import * as Clipboard from 'expo-clipboard'
import { useEffect, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Pressable,
  RefreshControl,
  View,
  type StyleProp,
  type ViewStyle
} from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, radius, space, useTheme, type ColorName } from '@/theme'
import { IconButton } from './Button'
import { Switch } from './controls'
import { Text } from './Text'
import { toast } from './toast'

/** SwitchRow is a row that turns something on or off, touched and read as one thing. */
export const SwitchRow = ({
  checked,
  onChange,
  ...row
}: Pick<RowProps, 'title' | 'icon' | 'value' | 'disabled'> & {
  checked: boolean
  onChange: (checked: boolean) => void
}) => (
  <Row
    {...row}
    checked={checked}
    onPress={() => {
      haptics.selection()
      onChange(!checked)
    }}
    trailing={<Switch checked={checked} onChange={onChange} disabled={row.disabled} />}
  />
)

interface RowProps {
  title: string
  icon?: IconName
  /** Under the title, in muted text. */
  value?: string
  /** At the end of the row: a switch, a count. */
  trailing?: ReactNode
  /** Opens another screen or a sheet: shows a chevron. */
  chevron?: boolean
  destructive?: boolean
  disabled?: boolean
  onPress?: () => void
  accessibilityLabel?: string
  /** The row is a switch, on or off. */
  checked?: boolean
}

/** Row is a line of a settings page or of the contact panel. */
export function Row({
  title,
  icon,
  value,
  trailing,
  chevron,
  destructive,
  disabled,
  onPress,
  accessibilityLabel,
  checked
}: RowProps) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      // What is at the end is only reached by itself when the row does nothing.
      accessible={!trailing || Boolean(onPress)}
      accessibilityRole={checked !== undefined ? 'switch' : onPress ? 'button' : undefined}
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={accessibilityLabel ?? (value ? `${title}, ${value}` : title)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {icon ? (
        <Icon name={icon} size={20} color={destructive ? 'destructive' : 'mutedForeground'} />
      ) : null}
      <View style={styles.rowText}>
        <Text size="base" color={destructive ? 'destructive' : 'foreground'}>
          {title}
        </Text>
        {value ? <Text color="mutedForeground">{value}</Text> : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevron-right-rounded" size={16} color="mutedForeground" /> : null}
    </Pressable>
  )
}

/** SectionLabel names a group of rows. */
export function SectionLabel({
  children,
  style
}: {
  children: string
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return (
    <View style={[styles.section, style]}>
      <Text color="mutedForeground" accessibilityRole="header">
        {children}
      </Text>
    </View>
  )
}

/** PressableCard is a card that opens something, with a fill while the finger is on it. */
export function PressableCard({
  onPress,
  children,
  style
}: {
  onPress?: () => void
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.card, style, pressed && onPress && styles.pressed]}
    >
      {children}
    </Pressable>
  )
}

const COPIED_MS = 1500

/** CopyButton copies a text and says so with a check. */
export function CopyButton({
  text,
  label = t('globals.terms.copy')
}: {
  text: string
  label?: string
}) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <IconButton
      size="icon-xs"
      icon={copied ? 'check-rounded' : 'content-copy-outline-rounded'}
      color={copied ? 'success' : 'mutedForeground'}
      label={label}
      onPress={async () => {
        await Clipboard.setStringAsync(text)
        haptics.selection()
        AccessibilityInfo.announceForAccessibility(t('globals.messages.copied'))
        setCopied(true)
      }}
    />
  )
}

/** copyText copies a text and says so in a notice. */
export async function copyText(text: string, message: string) {
  await Clipboard.setStringAsync(text)
  toast.success(message)
}

const PRIORITIES: Record<string, { icon: IconName; color: ColorName } | undefined> = {
  low: { icon: 'signal-cellular-alt-1-bar-rounded', color: 'mutedForeground' },
  medium: { icon: 'signal-cellular-alt-2-bar-rounded', color: 'warning600' },
  high: { icon: 'signal-cellular-alt-rounded', color: 'destructive' }
}

/** PriorityIcon marks a priority as the iPhone's reminders do, with one to three points of exclamation. */
export function PriorityIcon({ name }: { name: string }) {
  const { icon, color } = PRIORITIES[name.toLowerCase()] ?? {
    icon: 'remove-rounded',
    color: 'mutedForeground'
  }
  return <Icon name={icon} size={16} color={color} weight="700" />
}

/**
 * usePullToRefresh gives the control that updates a list when it is pulled down. It only turns while the
 * person asked for it, not in the updates made behind the screen.
 */
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const { colors } = useTheme()
  const [refreshing, setRefreshing] = useState(false)
  return (
    <RefreshControl
      refreshing={refreshing}
      tintColor={colors.mutedForeground}
      colors={[colors.primary]}
      onRefresh={async () => {
        setRefreshing(true)
        try {
          await refresh()
        } finally {
          setRefreshing(false)
        }
      }}
    />
  )
}

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(4),
    minHeight: 48,
    marginHorizontal: space(2),
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: radius.xl,
    borderCurve: 'continuous'
  },
  rowText: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: colors.chatHover },
  disabled: { opacity: 0.5 },
  section: { paddingHorizontal: space(6), paddingTop: space(3), paddingBottom: space(1.5) },
  card: {
    padding: space(3.5),
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card
  }
}))
