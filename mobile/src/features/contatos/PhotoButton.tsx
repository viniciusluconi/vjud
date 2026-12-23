import { Pressable, StyleSheet, View } from 'react-native'

import { Icon } from '@/icons/Icon'
import { createStyles, withAlpha } from '@/theme'
import { touched } from '@/ui/anchor'
import { Avatar } from '@/ui/Avatar'
import { Spinner } from '@/ui/Spinner'
import { PHOTO } from './ContactPage'

/** PhotoButton is the large photo at the top of someone's page, for who may change it. */
export function PhotoButton({
  name,
  uri,
  label,
  busy,
  disabled = busy,
  onPress
}: {
  name: string
  uri: string | null
  label: string
  /** The photo is being changed. */
  busy?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={(event) => {
        touched(event)
        onPress()
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: Boolean(busy), disabled }}
      style={({ pressed }) => [styles.photo, pressed && styles.pressed]}
    >
      <Avatar name={name} uri={uri} size={PHOTO} />
      {busy ? (
        <View style={styles.veil}>
          <Spinner size={20} />
        </View>
      ) : null}
      <View style={styles.badge}>
        <Icon name="photo-camera-outline-rounded" size={18} />
      </View>
    </Pressable>
  )
}

const BADGE = 38

const useStyles = createStyles((colors, { scheme }) => ({
  photo: { width: PHOTO, height: PHOTO },
  pressed: { opacity: 0.7 },
  veil: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: PHOTO / 2,
    backgroundColor: withAlpha(colors.background, 0.7)
  },
  // Cut out of the photo by a ring in the colour of the page.
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: BADGE,
    height: BADGE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BADGE / 2,
    borderWidth: 3,
    borderColor: scheme === 'dark' ? colors.background : colors.muted,
    backgroundColor: scheme === 'dark' ? colors.secondary : colors.card
  }
}))
