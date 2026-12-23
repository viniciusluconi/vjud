import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { createStyles, space } from '@/theme'
import { fonts } from '@/theme/typography'
import { touched } from '@/ui/anchor'
import { Glass } from '@/ui/Glass'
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
 * NameCapsule says, in the bar of a chat, who it is with: a photo, a name and a second line, in glass that is as tall as
 * the buttons beside it and no wider than what is written.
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
    <Glass interactive={Boolean(onPress)} style={styles.capsule}>
      <Pressable
        disabled={!onPress}
        onPress={(event) => {
          touched(event)
          onPress?.()
        }}
        accessibilityRole={onPress ? 'button' : 'header'}
        accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
        accessibilityHint={accessibilityHint}
        style={styles.content}
      >
        {photo}
        <View style={styles.names}>
          <Text weight="semibold" allowFontScaling={false} numberOfLines={1} style={styles.name}>
            {name}
          </Text>
          {detail ? (
            <Text
              size="12"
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
    </Glass>
  )
}

const useStyles = createStyles(() => ({
  capsule: { alignSelf: 'flex-start', maxWidth: '100%' },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 44,
    paddingLeft: 2,
    paddingRight: space(4)
  },
  names: { flexShrink: 1, minWidth: 0 },
  // As in the iPhone's own bars, these do not follow the size chosen for the texts.
  name: { fontSize: 16, lineHeight: 20 },
  detail: { lineHeight: 15 },
  typing: fonts.italic
}))
