import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { Icon, type IconName } from '@/icons/Icon'
import { createStyles, greyFill, space, type ColorName } from '@/theme'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'

interface Props {
  /** Before the label, in a group with `icons`. */
  icon?: IconName
  label: string
  /** What is known: a text, or something drawn. */
  children: ReactNode
  /** Under both. */
  note?: ReactNode
  /** The colour of the text. */
  color?: ColorName
  /** The value always under its label, as in the iPhone's own contacts. */
  stacked?: boolean
  /** Something it started is still going on: it turns, and is not touched meanwhile. */
  busy?: boolean
  onPress?: () => void
  /** Opens an address, instead of doing something here. */
  isLink?: boolean
  /** Drawn at the end, to say what a touch does. */
  mark?: IconName
  /** A small button at the end, apart from the row. */
  button?: ReactNode
  accessibilityLabel?: string
  /** What is chosen, for a row that is named by what it does. */
  accessibilityValue?: string
}

/**
 * DataRow is a line of a group with something that is known. As the iPhone does, a value that does not fit beside its
 * label goes under it, whole.
 */
export function DataRow({
  icon,
  label,
  children,
  note,
  color = 'mutedForeground',
  stacked,
  busy,
  onPress,
  isLink,
  mark,
  button,
  accessibilityLabel,
  accessibilityValue
}: Props) {
  const styles = useStyles()
  const isText = typeof children === 'string'
  const content = (
    <>
      {icon ? <Icon name={icon} size={26} style={styles.icon} /> : null}
      <View style={stacked ? styles.stack : styles.sides}>
        <Text
          size={stacked ? 'sm' : 'base'}
          color={stacked ? 'mutedForeground' : 'foreground'}
          style={styles.label}
        >
          {label}
        </Text>
        {isText ? (
          <Text size="base" color={color} selectable={!onPress} style={styles.value}>
            {children}
          </Text>
        ) : (
          <View style={styles.value}>{children}</View>
        )}
        {note ? <View style={styles.note}>{note}</View> : null}
      </View>
      {busy ? <Spinner /> : mark ? <Icon name={mark} size={14} color="mutedForeground" /> : null}
    </>
  )
  const box = [styles.row, button !== undefined && styles.besideButton]
  return (
    <View>
      {onPress ? (
        <Pressable
          onPress={onPress}
          disabled={busy}
          accessibilityRole={isLink ? 'link' : 'button'}
          accessibilityLabel={accessibilityLabel ?? (isText ? `${label}: ${children}` : label)}
          accessibilityValue={accessibilityValue ? { text: accessibilityValue } : undefined}
          accessibilityState={{ disabled: busy, busy }}
          style={({ pressed }) => [box, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={
            accessibilityLabel ?? (isText && !note ? `${label}: ${children}` : undefined)
          }
          style={box}
        >
          {content}
        </View>
      )}
      {button ? (
        <View style={styles.button} pointerEvents="box-none">
          {button}
        </View>
      ) : null}
    </View>
  )
}

/** The room of a small button at the end of the row. */
const BUTTON = 44

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2.5),
    minHeight: 50,
    paddingHorizontal: space(5),
    paddingVertical: space(2)
  },
  besideButton: { paddingRight: BUTTON + space(2) },
  sides: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space(3)
  },
  stack: { flex: 1, minWidth: 0, gap: 1 },
  // The first of the texts begins where the line between two rows does.
  icon: { marginRight: space(1.5) },
  label: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  value: { flexShrink: 1, minWidth: 0 },
  note: { width: '100%', paddingTop: space(1) },
  pressed: { backgroundColor: greyFill(colors) },
  button: {
    position: 'absolute',
    top: 0,
    right: space(1.5),
    bottom: 0,
    width: BUTTON,
    alignItems: 'center',
    justifyContent: 'center'
  }
}))
