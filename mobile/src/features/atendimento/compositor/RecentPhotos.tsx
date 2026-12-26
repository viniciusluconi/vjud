import { Image } from 'expo-image'
import * as ImagePicker from 'expo-image-picker'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { formatDuration } from '@/shared/atendimento'
import { createStyles } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { recentPhotos, type RecentPhoto as Photo } from '../../../../modules/visualizador'

/** How many are in a line, and how many are brought. */
export const COLUMNS = 4
const LIMIT = 100
/** The iPhone asks for the photos once the tray is there, and not while it comes up. */
const TRAY_COMES_MS = 700

/** useRecentPhotos gives the newest photos of the phone. The first time, the iPhone asks whether they can be seen. */
export function useRecentPhotos(wanted: boolean) {
  const [photos, setPhotos] = useState<Photo[]>([])
  useEffect(() => {
    if (!wanted) return
    let left = false
    const bring = async () => {
      let access = await ImagePicker.getMediaLibraryPermissionsAsync()
      if (!access.granted && access.canAskAgain) {
        await new Promise((resolve) => setTimeout(resolve, TRAY_COMES_MS))
        if (left) return
        access = await ImagePicker.requestMediaLibraryPermissionsAsync()
      }
      if (!access.granted || left) return
      const found = await recentPhotos(LIMIT)
      if (!left) setPhotos(found)
    }
    // Without them the tray still has the button that opens the iPhone's own photos.
    bring().catch(() => undefined)
    return () => {
      left = true
    }
  }, [wanted])
  return photos
}

/** RecentPhoto is one of them in the tray. A touch puts it in the message. */
export function RecentPhoto({
  photo: { id, isVideo, seconds },
  size,
  onPress
}: {
  photo: Photo
  size: number
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={t(isVideo ? 'conversation.media.video' : 'conversation.media.image')}
      style={({ pressed }) => [
        styles.photo,
        { width: size, height: size },
        pressed && styles.pressed
      ]}
    >
      <Image
        source={{ uri: `ph://${id}` }}
        recyclingKey={id}
        contentFit="cover"
        style={StyleSheet.absoluteFill}
      />
      {isVideo ? (
        <View style={styles.length}>
          <Icon name="videocam-rounded" size={14} tint={fixedColors.white} />
          <Text size="11" weight="semibold" tabular style={styles.white}>
            {formatDuration(seconds)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  photo: { overflow: 'hidden', backgroundColor: colors.accent },
  pressed: { opacity: 0.7 },
  length: {
    position: 'absolute',
    left: 5,
    right: 5,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  white: {
    color: fixedColors.white,
    textShadowColor: fixedColors.photoShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1
  }
}))
