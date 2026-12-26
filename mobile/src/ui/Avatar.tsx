import { Image } from 'expo-image'
import { useState } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'

import { fileSource } from '@/api/client'
import type { Availability } from '@/api/types/account'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { avatarColor } from '@/lib/avatar'
import { useBackOnline } from '@/realtime/network'
import { createStyles, useTheme, type ColorName } from '@/theme'

interface Props {
  /** The name shown beside it, which picks the placeholder's colour. */
  name: string | null | undefined
  uri?: string | null
  size?: number
  /** A team shows a group instead of a person. */
  group?: boolean
  /** An AI assistant without a photo shows its robot. */
  assistant?: boolean
  presence?: Availability | null
  style?: StyleProp<ViewStyle>
}

/** Avatar shows a person's photo or, without one, WhatsApp's coloured placeholder. Never initials. */
export function Avatar({ name, uri, size = 40, group, assistant, presence, style }: Props) {
  const styles = useStyles()
  const { colors } = useTheme()
  const [broken, setBroken] = useState('')
  useBackOnline(() => setBroken(''))
  const { surface, content } = avatarColor(name)
  const source = uri && broken !== uri ? fileSource(uri) : null
  // The robot fills more of the smallest circle, where half of it could not be told. The others are as in WhatsApp Web.
  const icon = Math.round(size * (assistant ? (size > 20 ? 0.5 : 0.7) : 0.45))
  return (
    <View style={[{ width: size, height: size }, style]} accessibilityElementsHidden>
      <View
        style={[
          styles.circle,
          {
            borderRadius: size / 2,
            backgroundColor: assistant ? colors.primary : colors[surface]
          }
        ]}
      >
        {assistant ? (
          <Icon name="smart-toy-outline-rounded" size={icon} color="primaryForeground" />
        ) : (
          <Icon name={group ? 'group-rounded' : 'person-rounded'} size={icon} color={content} />
        )}
        {source ? (
          <Image
            source={source}
            style={styles.photo}
            contentFit="cover"
            transition={100}
            cachePolicy="memory"
            recyclingKey={uri ?? undefined}
            onError={() => setBroken(uri ?? '')}
          />
        ) : (
          <View style={[styles.ring, { borderRadius: size / 2 }]} />
        )}
      </View>
      {presence ? <StatusDot status={presence} style={styles.presence} /> : null}
    </View>
  )
}

const PRESENCE: Record<string, { icon: IconName; color: ColorName }> = {
  online: { icon: 'check-circle-rounded', color: 'success' },
  away: { icon: 'check-circle-rounded', color: 'success' },
  away_manual: { icon: 'schedule-rounded', color: 'warning' },
  away_and_reassigning: { icon: 'schedule-rounded', color: 'warning' }
}

export const presenceLabel = (status: Availability) =>
  status === 'online' || status === 'away'
    ? t('globals.terms.online')
    : status === 'offline'
      ? t('globals.terms.offline')
      : t('globals.terms.away')

/** StatusDot tells whether an agent is there: a check, a clock, or an empty circle. */
export function StatusDot({
  status,
  style
}: {
  status: Availability
  style?: StyleProp<ViewStyle>
}) {
  const styles = useStyles()
  const { colors } = useTheme()
  const mark = PRESENCE[status]
  return (
    <View style={[styles.dot, style]} accessible accessibilityLabel={presenceLabel(status)}>
      {mark ? (
        <Icon name={mark.icon} size={12} color={mark.color} />
      ) : (
        <View style={[styles.hollow, { borderColor: colors.mutedForeground }]} />
      )}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  circle: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.secondary
  },
  ring: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1,
    borderColor: colors.avatarOutline
  },
  presence: { position: 'absolute', right: -1, bottom: -1 },
  dot: {
    width: 13,
    height: 13,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background
  },
  hollow: { width: 9, height: 9, borderRadius: 5, borderWidth: 2 }
}))
