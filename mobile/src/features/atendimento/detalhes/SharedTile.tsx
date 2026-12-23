import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { SharedFile } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { formatDuration, isPicture, isVideo } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { filePath, pictureSource, thumbnailPath } from '../conversa/attachments'
import { DocumentIcon } from '../conversa/DocumentCard'
import { useVideoPoster } from '../conversa/videoPoster'

/** SharedTile is a square with a photo, the first frame of a video, or a document's icon and name. */
export function SharedTile({
  file: { attachment },
  size,
  round,
  onPress
}: {
  file: SharedFile
  size: number
  /** With round corners, for one that does not touch the others. */
  round?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  const picture = isPicture(attachment)
  const video = isVideo(attachment)
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={video ? t('conversation.media.playVideo') : attachment.name}
      style={({ pressed }) => [
        styles.tile,
        round && styles.round,
        { width: size, height: size },
        pressed && styles.pressed
      ]}
    >
      {picture ? (
        <Photo attachment={attachment} />
      ) : video ? (
        <Film attachment={attachment} />
      ) : (
        <View style={styles.document}>
          <DocumentIcon name={attachment.name} />
          <Text
            size="11"
            color="mutedForeground"
            align="center"
            numberOfLines={2}
            // The square does not grow with the letters.
            maxFontSizeMultiplier={1.2}
            style={styles.name}
          >
            {attachment.name}
          </Text>
        </View>
      )}
    </Pressable>
  )
}

type Attached = Pick<SharedFile, 'attachment'>

/** The small picture first, and the photo itself when there is none. */
function Photo({ attachment }: Attached) {
  const styles = useStyles()
  const paths = [thumbnailPath(attachment), filePath(attachment)]
  const [failures, setFailures] = useState(0)
  const path = paths[failures]
  if (!path) {
    return (
      <View style={styles.document}>
        <Icon name="hide-image-outline-rounded" size={24} color="mutedForeground" />
      </View>
    )
  }
  return (
    <Image
      source={pictureSource(path)}
      contentFit="cover"
      cachePolicy="memory"
      recyclingKey={path}
      style={StyleSheet.absoluteFill}
      onError={() => setFailures(failures + 1)}
    />
  )
}

function Film({ attachment }: Attached) {
  const styles = useStyles()
  const poster = useVideoPoster(attachment, true)
  return (
    <>
      <Image source={poster?.image} contentFit="cover" style={StyleSheet.absoluteFill} />
      <View style={styles.shade} />
      <View style={styles.length}>
        <Icon name="play-arrow-rounded" size={14} tint={fixedColors.white} />
        {poster ? (
          <Text size="11" style={styles.onPhoto}>
            {formatDuration(poster.seconds)}
          </Text>
        ) : null}
      </View>
    </>
  )
}

const useStyles = createStyles((colors) => ({
  tile: { overflow: 'hidden', backgroundColor: withAlpha(colors.foreground, 0.06) },
  round: { borderRadius: 14, borderCurve: 'continuous' },
  pressed: { opacity: 0.7 },
  document: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1.5),
    padding: space(2)
  },
  name: { lineHeight: 14 },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 32,
    backgroundImage: `linear-gradient(to top, ${withAlpha(fixedColors.black, 0.5)}, ${withAlpha(fixedColors.black, 0)})`
  },
  length: {
    position: 'absolute',
    left: 6,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1)
  },
  onPhoto: { color: fixedColors.white }
}))
