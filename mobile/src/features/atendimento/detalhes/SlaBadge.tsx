import { useEffect, useState } from 'react'
import { View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { Text } from '@/ui/Text'
import { slaOf } from './sla'

const TICK = 30_000

/** SlaBadge tells how an answer is against its deadline, and counts while there is time. */
export function SlaBadge({ due, done }: { due: string; done: string | null }) {
  const styles = useStyles()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK)
    return () => clearInterval(timer)
  }, [])

  const { state, time } = slaOf(due, done, now)
  if (state === 'met') {
    return (
      <View accessible accessibilityLabel={t('sla.met')}>
        <Icon name="check-circle-outline-rounded" size={14} color="success" />
      </View>
    )
  }
  const late = state === 'late'
  const text = late ? `${t('sla.overdueBy')} ${time}` : time
  return (
    <View
      accessible
      accessibilityLabel={late ? text : t('app.sla.left', { time })}
      style={[styles.badge, late ? styles.late : styles.left]}
    >
      <Icon
        name={late ? 'error-outline-rounded' : 'schedule-outline-rounded'}
        size={12}
        color={late ? 'destructive' : 'warning600'}
      />
      <Text size="xs" weight="medium" color={late ? 'destructive' : 'warning'} tabular>
        {text}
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
    paddingHorizontal: space(1.5),
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1
  },
  late: {
    borderColor: withAlpha(colors.destructive, 0.2),
    backgroundColor: withAlpha(colors.destructive, 0.1)
  },
  left: {
    borderColor: withAlpha(colors.warning, 0.2),
    backgroundColor: withAlpha(colors.warning, 0.1)
  }
}))
