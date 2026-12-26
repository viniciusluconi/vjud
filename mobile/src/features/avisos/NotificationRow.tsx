import { use } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useMinute } from '@/lib/clock'
import { relativeTime } from '@/lib/dates'
import { openFromAnywhere } from '@/navigation/open'
import { createStyles, greyFill, space } from '@/theme'
import { BLOCK_RADIUS, Skeleton } from '@/ui/Card'
import { WithMenu } from '@/ui/menus'
import { SwipeRow, Uncovered } from '@/ui/SwipeRow'
import { Text } from '@/ui/Text'
import { lookOf, markRead, remove, targetOf, type AppNotification } from './notifications'

/** A finger that goes on to scroll the list does not light the row. */
const PRESS_DELAY = 70

/**
 * NotificationRow is one notification: a touch opens what it is about, and pulled aside or held it is marked as read or
 * deleted.
 */
export function NotificationRow({ item }: { item: AppNotification }) {
  const target = targetOf(item)
  const age = relativeTime(item.created_at, useMinute())
  const read = {
    label: t('globals.messages.markAsRead'),
    icon: 'check-rounded',
    run: () => void markRead(item.id)
  } as const
  const erase = {
    label: t('globals.messages.delete'),
    icon: 'delete-outline-rounded',
    run: () => void remove(item.id)
  } as const

  const open = () => {
    if (!item.is_read) read.run()
    if (target) openFromAnywhere(target)
  }

  return (
    <SwipeRow
      enabled
      leading={item.is_read ? [] : [{ ...read, label: t('globals.terms.read'), tone: 'primary' }]}
      trailing={[{ ...erase, tone: 'destructive' }]}
    >
      <WithMenu
        items={[
          !item.is_read && { label: read.label, icon: read.icon, onPress: read.run },
          { label: erase.label, icon: erase.icon, destructive: true, onPress: erase.run }
        ]}
        surface="background"
        radius={BLOCK_RADIUS}
      >
        {(onLongPress) => (
          <Pressable
            onPress={open}
            onLongPress={onLongPress}
            unstable_pressDelay={PRESS_DELAY}
            accessibilityRole="button"
            accessibilityLabel={[
              item.is_read ? '' : t('app.state.unread'),
              item.title,
              item.body,
              age
            ]
              .filter(Boolean)
              .join('. ')}
            accessibilityActions={[
              ...(item.is_read ? [] : [{ name: 'read', label: read.label }]),
              { name: 'erase', label: erase.label }
            ]}
            onAccessibilityAction={({ nativeEvent }) =>
              nativeEvent.actionName === 'read' ? read.run() : erase.run()
            }
          >
            {({ pressed }) => <Layout item={item} age={age} pressed={pressed} />}
          </Pressable>
        )}
      </WithMenu>
    </SwipeRow>
  )
}

function Layout({ item, age, pressed }: { item: AppNotification; age: string; pressed: boolean }) {
  const styles = useStyles()
  const isCard = use(Uncovered)
  const { icon, color } = lookOf(item.notification_type)
  const unread = !item.is_read
  return (
    <View style={styles.row}>
      {pressed ? <View style={styles.filled} /> : null}
      <View style={styles.kind}>
        <Icon name={icon} size={22} color={color} />
      </View>
      <View style={styles.beside}>
        <View style={styles.first}>
          <Text size="base" weight={unread ? 'semibold' : 'normal'} style={styles.title}>
            {item.title}
          </Text>
          <Text color={unread ? 'primaryText' : 'mutedForeground'}>{age}</Text>
        </View>
        <View style={styles.second}>
          <Text color="mutedForeground" numberOfLines={2} style={styles.title}>
            {item.body}
          </Text>
          {unread ? <View style={styles.dot} /> : null}
        </View>
        <View style={[styles.line, isCard && styles.hidden]} />
      </View>
    </View>
  )
}

const LOADING_ROWS = 8

/** LoadingRows holds the place of the first notifications. */
export function LoadingRows() {
  const styles = useStyles()
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t('globals.terms.loading')}
    >
      {Array.from({ length: LOADING_ROWS }, (_, index) => (
        <View key={index} style={styles.row}>
          <Skeleton style={styles.kind} />
          <View style={[styles.beside, styles.bars]}>
            <Skeleton style={[styles.bar, index % 2 ? styles.long : styles.longer]} />
            <Skeleton style={[styles.bar, styles.half]} />
          </View>
        </View>
      ))}
    </View>
  )
}

const KIND = 44
const DOT = 10

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    gap: space(3),
    minHeight: KIND + space(6),
    paddingLeft: space(4)
  },
  filled: { ...StyleSheet.absoluteFill, backgroundColor: greyFill(colors) },
  kind: {
    width: KIND,
    height: KIND,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space(3),
    borderRadius: KIND / 2,
    backgroundColor: greyFill(colors)
  },
  beside: { flex: 1, minWidth: 0, paddingTop: space(3) },
  first: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space(2),
    paddingRight: space(4)
  },
  title: { flex: 1 },
  second: {
    flexDirection: 'row',
    flexGrow: 1,
    alignItems: 'center',
    gap: space(4),
    paddingTop: 2,
    paddingRight: space(4),
    paddingBottom: space(3)
  },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.success },
  line: { height: 0.5, marginRight: space(4), backgroundColor: colors.border },
  hidden: { opacity: 0 },
  bars: { gap: space(2.5), paddingTop: space(4), paddingBottom: space(4) },
  bar: { height: 13 },
  long: { width: '70%' },
  longer: { width: '82%' },
  half: { width: '50%' }
}))
