import { Image } from 'expo-image'
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useBackOnline } from '@/realtime/network'
import { formatDuration, isPicture, isVideo } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Mark } from '@/ui/controls'
import { Text } from '@/ui/Text'
import { filePath, pictureSource, thumbnailPath, type FileLike } from '../conversa/attachments'
import { DocumentIcon } from '../conversa/DocumentCard'
import { useVideoPoster } from '../conversa/videoPoster'

/** SharedTile is a square with a photo, the first frame of a video, or a document's icon and name. */
export function SharedTile({
  file,
  size,
  round,
  author,
  selected,
  onPress,
  onLongPress
}: {
  file: FileLike
  size: number
  /** With round corners, for one that does not touch the others. */
  round?: boolean
  /** Who sent it, over the end of the picture. */
  author?: string
  /** While several are being chosen: whether this one is. */
  selected?: boolean
  onPress: () => void
  onLongPress?: () => void
}) {
  const styles = useStyles()
  const picture = isPicture(file)
  const video = isVideo(file)
  const selecting = selected !== undefined
  const name = video ? t('conversation.media.playVideo') : file.name
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={selecting ? 'checkbox' : 'imagebutton'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={[name, author].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        styles.tile,
        round && styles.round,
        { width: size, height: size },
        pressed && styles.pressed
      ]}
    >
      {picture ? (
        <Photo file={file} />
      ) : video ? (
        <Film file={file} raised={author !== undefined} />
      ) : (
        <View style={styles.document}>
          <DocumentIcon name={file.name} />
          <Text
            size="11"
            color="mutedForeground"
            align="center"
            numberOfLines={2}
            // The square does not grow with the letters.
            maxFontSizeMultiplier={1.2}
            style={styles.name}
          >
            {file.name}
          </Text>
        </View>
      )}
      {author ? (
        <View style={styles.foot}>
          <Text
            size="11"
            weight="semibold"
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={styles.onPhoto}
          >
            {author}
          </Text>
        </View>
      ) : null}
      {selecting ? (
        <View style={[styles.choice, selected && styles.chosen]}>
          <Mark checked={selected} />
        </View>
      ) : null}
    </Pressable>
  )
}

/** The small picture first, and the photo itself when there is none. */
function Photo({ file }: { file: FileLike }) {
  const styles = useStyles()
  const paths = [thumbnailPath(file), filePath(file)]
  const [failures, setFailures] = useState(0)
  useBackOnline(() => setFailures(0))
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
      testID="foto"
      source={pictureSource(path)}
      contentFit="cover"
      cachePolicy="memory"
      recyclingKey={path}
      style={StyleSheet.absoluteFill}
      onError={() => setFailures(failures + 1)}
    />
  )
}

function Film({ file, raised }: { file: FileLike; raised: boolean }) {
  const styles = useStyles()
  const poster = useVideoPoster(file, true)
  return (
    <>
      <Image source={poster?.image} contentFit="cover" style={StyleSheet.absoluteFill} />
      {raised ? null : <View style={styles.shade} />}
      <View style={[styles.length, raised && styles.raised]}>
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

/** What makes a text readable over the end of any picture. */
const SHADE = `linear-gradient(to top, ${withAlpha(fixedColors.black, 0.5)}, ${withAlpha(fixedColors.black, 0)})`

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
    backgroundImage: SHADE
  },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 44,
    justifyContent: 'flex-end',
    paddingHorizontal: 6,
    paddingBottom: 4,
    backgroundImage: SHADE
  },
  // Over the name.
  raised: { bottom: 20 },
  choice: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'flex-end',
    padding: 6
  },
  chosen: { backgroundColor: withAlpha(fixedColors.white, 0.35) },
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
