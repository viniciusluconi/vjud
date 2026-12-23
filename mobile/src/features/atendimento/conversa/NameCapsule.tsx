import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { createStyles } from '@/theme'
import { fonts } from '@/theme/typography'
import { touched } from '@/ui/anchor'
import { Text } from '@/ui/Text'

/** The size of the photo in it. */
export const CAPSULE_PHOTO = 40

interface Props {
  photo: ReactNode
  name: string
  /** The second line, such as an address. */
  detail?: string
  /** The second line says what the other side is doing now. */
  typing?: boolean
  /** At the end, such as what says that there is something to choose. */
  trailing?: ReactNode
  /** What a touch does, for who does not see the screen. */
  accessibilityHint?: string
  onPress?: () => void
}

/**
 * NameCapsule says, in the bar of a chat, who it is with: a photo, a name and a second line, right on the bar as in
 * WhatsApp, as tall as the buttons beside it.
 */
export function NameCapsule({
  photo,
  name,
  detail,
  typing,
  trailing,
  accessibilityHint,
  onPress
}: Props) {
  const styles = useStyles()
  return (
    <Pressable
      disabled={!onPress}
      onPress={(event) => {
        touched(event)
        onPress?.()
      }}
      accessibilityRole={onPress ? 'button' : 'header'}
      accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.content, pressed && styles.pressed]}
    >
      {photo}
      <View style={styles.names}>
        <Text weight="semibold" allowFontScaling={false} numberOfLines={1} style={styles.name}>
          {name}
        </Text>
        {detail ? (
          <Text
            size="xs"
            color="mutedForeground"
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.detail, typing && styles.typing]}
          >
            {detail}
          </Text>
        ) : null}
      </View>
      {trailing}
    </Pressable>
  )
}

const useStyles = createStyles(() => ({
  content: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 9, height: 44 },
  pressed: { opacity: 0.5 },
  names: { flexShrink: 1, minWidth: 0 },
  // As in the iPhone's own bars, these do not follow the size chosen for the texts.
  name: { fontSize: 17, lineHeight: 21 },
  detail: { lineHeight: 16 },
  typing: fonts.italic
}))
