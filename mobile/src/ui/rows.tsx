import * as Clipboard from 'expo-clipboard'
import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, RefreshControl, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Circle, Rect } from 'react-native-svg'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, radius, space, useTheme, type ColorName } from '@/theme'
import { IconButton } from './Button'
import { Text } from './Text'
import { toast } from './toast'

interface RowProps {
  title: string
  icon?: IconName
  iconColor?: ColorName
  leading?: ReactNode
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
}

/** Row is a line of a settings page or of the contact panel. */
export function Row({
  title,
  icon,
  iconColor = 'mutedForeground',
  leading,
  value,
  trailing,
  chevron,
  destructive,
  disabled,
  onPress,
  accessibilityLabel
}: RowProps) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      // What is at the end is only reached by itself when the row does nothing.
      accessible={!trailing || Boolean(onPress)}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? (value ? `${title}, ${value}` : title)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {leading}
      {icon ? <Icon name={icon} size={20} color={destructive ? 'destructive' : iconColor} /> : null}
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
  onLongPress,
  children,
  selected,
  style,
  accessibilityLabel
}: {
  onPress?: () => void
  onLongPress?: () => void
  children: ReactNode
  selected?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [
        styles.card,
        style,
        selected && styles.cardSelected,
        pressed && (onPress || onLongPress) && styles.pressed
      ]}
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

const PRIORITIES: Record<string, { level: number; color: ColorName }> = {
  low: { level: 1, color: 'mutedForeground' },
  medium: { level: 2, color: 'warning600' },
  high: { level: 3, color: 'destructive' }
}

/** PriorityIcon draws a priority as one to three bars. */
export function PriorityIcon({ name, size = 13 }: { name: string; size?: number }) {
  const { colors } = useTheme()
  const priority = PRIORITIES[name.toLowerCase()]
  return (
    <Svg width={size} height={size} viewBox="0 0 13 13">
      {priority ? (
        [0, 1, 2].map((bar) => (
          <Rect
            key={bar}
            x={bar * 5}
            y={8 - bar * 4}
            width={3}
            height={5 + bar * 4}
            rx={1}
            fill={bar < priority.level ? colors[priority.color] : colors.border}
          />
        ))
      ) : (
        <Circle cx={6.5} cy={6.5} r={4} fill={colors.mutedForeground} />
      )}
    </Svg>
  )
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
        haptics.light()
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
  },
  cardSelected: { borderColor: colors.ring, backgroundColor: colors.accent }
}))
