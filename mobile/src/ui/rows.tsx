import * as Clipboard from 'expo-clipboard'
import {
  Children,
  Fragment,
  isValidElement,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'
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
import { createStyles, greyFill, space, useTheme, type ColorName } from '@/theme'
import { touched } from './anchor'
import { IconButton } from './Button'
import { BLOCK_RADIUS } from './Card'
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
  /** One of the set, or something drawn as big as them. */
  icon?: IconName | ReactElement
  /** Under the title, in muted text. */
  value?: string
  /** At the end of the line, or under the title when it does not fit there, in muted text: what is chosen. */
  detail?: string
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

/** Row is a line of a group: a setting, something of a contact, or what opens another screen. */
export function Row({
  title,
  icon,
  value,
  detail,
  trailing,
  chevron,
  destructive,
  disabled,
  onPress,
  accessibilityLabel = [title, detail, value].filter(Boolean).join(', '),
  checked
}: RowProps) {
  const styles = useStyles()
  const color = destructive ? 'destructive' : 'foreground'
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress?.()
      }}
      disabled={disabled || !onPress}
      // What is at the end is only reached by itself when the row does nothing.
      accessible={!trailing || Boolean(onPress)}
      accessibilityRole={checked !== undefined ? 'switch' : onPress ? 'button' : undefined}
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {typeof icon === 'string' ? <Icon name={icon} size={26} color={color} /> : icon}
      <View style={styles.rowText}>
        <View style={styles.sides}>
          <Text size="base" color={color} style={styles.title}>
            {title}
          </Text>
          {detail ? (
            <Text size="base" color="mutedForeground" style={styles.detail}>
              {detail}
            </Text>
          ) : null}
        </View>
        {value ? (
          <Text size="xs" color="mutedForeground">
            {value}
          </Text>
        ) : null}
      </View>
      {trailing}
      {chevron ? <Icon name="chevron-right-rounded" size={14} color="mutedForeground" /> : null}
    </Pressable>
  )
}

/**
 * Lined is one thing under the other with a line between them. Each keeps its own key: with its place as the key, what
 * comes after one that appears would begin again, and lose what was in it.
 */
export const Lined = ({ children, line }: { children: ReactNode; line: ReactNode }) =>
  Children.toArray(children).map((child, index) => (
    <Fragment key={isValidElement(child) ? child.key : index}>
      {index ? line : null}
      {child}
    </Fragment>
  ))

/** Where the line between two rows begins, when they have an icon. */
const AFTER_ICON = space(5) + 26 + space(4)

/** Group is the iPhone's block of rows, with a line between them. */
export function Group({
  title,
  footer,
  icons,
  filled,
  children,
  style
}: {
  title?: string
  /** Under the block, in small text. */
  footer?: string
  /** Of the grey that shows over a sheet, which is of the colour of the block. */
  filled?: boolean
  /** The rows begin with an icon, and the line between them after it. */
  icons?: boolean
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  return (
    <View style={style}>
      {title ? <SectionLabel>{title}</SectionLabel> : null}
      <View style={[styles.group, filled && styles.filled]}>
        <Lined line={<View style={[styles.line, { marginLeft: icons ? AFTER_ICON : space(5) }]} />}>
          {children}
        </Lined>
      </View>
      {footer ? (
        <Text size="xs" color="mutedForeground" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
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
      <Text size="base" weight="semibold" color="mutedForeground" accessibilityRole="header">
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
      onPress={(event) => {
        touched(event)
        onPress?.()
      }}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.card, style, pressed && onPress && styles.cardPressed]}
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
  medium: { icon: 'signal-cellular-alt-2-bar-rounded', color: 'warningText' },
  high: { icon: 'signal-cellular-alt-rounded', color: 'destructive' }
}

/** PriorityIcon marks a priority as the iPhone's reminders do, with one to three points of exclamation. */
export function PriorityIcon({ name }: { name: string }) {
  const { icon, color } = PRIORITIES[name.toLowerCase()] ?? {
    icon: 'remove-rounded',
    color: 'mutedForeground'
  }
  return <Icon name={icon} size={16} color={color} />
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
    minHeight: 50,
    paddingHorizontal: space(5),
    paddingVertical: space(2)
  },
  rowText: { flex: 1, minWidth: 0 },
  // As the iPhone does, a detail that does not fit beside the title goes under it, whole.
  sides: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space(3) },
  title: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  detail: { flexShrink: 1, minWidth: 0 },
  pressed: { backgroundColor: greyFill(colors) },
  disabled: { opacity: 0.4 },
  cardPressed: { opacity: 0.7 },
  group: {
    backgroundColor: colors.card,
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  filled: { backgroundColor: greyFill(colors) },
  line: { height: 1, marginRight: space(4), backgroundColor: colors.border },
  footer: { paddingHorizontal: space(5), paddingTop: space(2) },
  section: { paddingHorizontal: space(5), paddingBottom: space(2) },
  card: {
    padding: space(4),
    borderRadius: BLOCK_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.card
  }
}))
