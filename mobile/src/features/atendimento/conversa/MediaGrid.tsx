import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { formatDuration, isVideo } from '@/shared/atendimento'
import { createStyles, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { fileKey, filePath, pictureSource, thumbnailPath, type FileLike } from './attachments'
import { useVideoPoster } from './videoPoster'

// WhatsApp's largest picture in a bubble. Very wide or very tall ones are cut to the smallest sides.
const MAX_WIDTH = 330
const MAX_HEIGHT = 338
const MIN_WIDTH = 170
const MIN_HEIGHT = 100
const GAP = 3
const ALBUM_TILES = 4
const STICKER = 190

export interface Box {
  width: number
  height: number
}

/** mediaBox is the size of a picture on its own, by its shape. Until that is known it is a 4:3 frame. */
function mediaBox(ratio: number | undefined, room: number): Box {
  let width = MAX_WIDTH
  let height = MAX_WIDTH * 0.75
  if (ratio && ratio >= MAX_WIDTH / MAX_HEIGHT) {
    height = Math.max(MAX_WIDTH / ratio, MIN_HEIGHT)
  } else if (ratio) {
    width = Math.max(MAX_HEIGHT * ratio, MIN_WIDTH)
    height = MAX_HEIGHT
  }
  const scale = Math.min(1, room / width)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

// Shapes already seen: a message that comes back to the screen has its size from the start.
const ratios = new Map<string, number>()

/** useMediaBox gives the box of a message's photos and videos, and learns the shape of one on its own. */
export function useMediaBox(files: FileLike[], room: number) {
  const key = files.length === 1 ? fileKey(files[0]!) : ''
  // What was on its way and arrived has another address, and the same shape.
  const [seen, setSeen] = useState<number>()
  const onRatio = (ratio: number) => {
    ratios.set(key, ratio)
    setSeen(ratio)
  }
  if (files.length > 1) {
    const width = Math.min(MAX_WIDTH, room)
    return { box: { width, height: width }, onRatio }
  }
  return { box: mediaBox(ratios.get(key) ?? seen, room), onRatio }
}

interface Props {
  files: FileLike[]
  box: Box
  onRatio: (ratio: number) => void
  /** The time goes over the last picture, which is darker at the bottom for it. */
  shade?: boolean
  onOpen: (file: FileLike) => void
}

/** MediaGrid shows a message's photos and videos: one in its own shape, or several as an album. */
export function MediaGrid({ files, box, onRatio, shade, onOpen }: Props) {
  const styles = useStyles()
  const [only] = files
  if (files.length === 1 && only) {
    return (
      <View style={box}>
        <Tile file={only} shade={shade} onRatio={onRatio} onPress={() => onOpen(only)} />
      </View>
    )
  }
  const side = (box.width - GAP) / 2
  const shown = files.slice(0, ALBUM_TILES)
  return (
    <View style={[styles.album, { width: box.width }]}>
      {shown.map((file, index) => (
        <View
          key={fileKey(file)}
          style={{
            height: side,
            width: files.length === 3 && index === 2 ? box.width : side
          }}
        >
          <Tile
            file={file}
            shade={shade && index === shown.length - 1}
            more={index === ALBUM_TILES - 1 ? files.length - ALBUM_TILES : 0}
            onPress={() => onOpen(file)}
          />
        </View>
      ))}
    </View>
  )
}

interface TileProps {
  file: FileLike
  shade?: boolean
  /** How many more the album has. */
  more?: number
  onRatio?: (ratio: number) => void
  onPress: () => void
}

function Tile({ file, shade, more = 0, onRatio, onPress }: TileProps) {
  const styles = useStyles()
  const [failed, setFailed] = useState(false)
  const video = isVideo(file)
  const label = video
    ? t('conversation.media.playVideo')
    : t('conversation.media.openPhoto', { name: file.name })
  const poster = useVideoPoster(file, video)
  const ratio = poster && poster.image.width / poster.image.height

  useEffect(() => {
    if (ratio) onRatio?.(ratio)
  }, [ratio, onRatio])

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="imagebutton"
      accessibilityLabel={more > 0 ? `${label}, +${more}` : label}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      {failed ? (
        <View style={styles.failed}>
          <Icon name="hide-image-outline-rounded" size={24} color="mutedForeground" />
          <Text size="xs" color="mutedForeground" numberOfLines={1}>
            {file.name}
          </Text>
        </View>
      ) : (
        <>
          {video || !file.uuid ? null : (
            <Image
              source={pictureSource(thumbnailPath(file))}
              contentFit="cover"
              // The `placeholder` of the picture below would be kept on the phone.
              cachePolicy="memory"
              style={StyleSheet.absoluteFill}
            />
          )}
          <Image
            source={video ? poster?.image : pictureSource(filePath(file))}
            contentFit="cover"
            cachePolicy="memory"
            style={StyleSheet.absoluteFill}
            onLoad={({ source }) => {
              if (!video && source.height) onRatio?.(source.width / source.height)
            }}
            onError={() => setFailed(!video)}
          />
        </>
      )}
      {shade || video ? <View style={styles.shade} /> : null}
      {video ? (
        <>
          <View style={styles.center}>
            <View style={styles.play}>
              <Icon name="play-arrow-rounded" size={20} tint={fixedColors.white} />
            </View>
          </View>
          {poster ? (
            <View style={styles.length}>
              <Icon name="videocam-outline-rounded" size={14} tint={fixedColors.white} />
              <Text size="11" style={styles.onPhoto}>
                {formatDuration(poster.seconds)}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}
      {more > 0 ? (
        <View style={[styles.center, styles.veil]}>
          <Text size="3xl" style={styles.onPhoto}>{`+${more}`}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

/** Sticker sits on the wallpaper, without a bubble. */
export function Sticker({ file, onOpen }: { file: FileLike; onOpen: (file: FileLike) => void }) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={() => onOpen(file)}
      accessibilityRole="imagebutton"
      accessibilityLabel={t('conversation.media.sticker')}
    >
      <Image
        source={pictureSource(filePath(file))}
        contentFit="contain"
        cachePolicy="memory"
        style={styles.sticker}
      />
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  album: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 6,
    backgroundColor: withAlpha(colors.foreground, 0.1)
  },
  pressed: { opacity: 0.8 },
  failed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1),
    padding: space(2)
  },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 40,
    backgroundImage: `linear-gradient(to top, ${withAlpha(fixedColors.black, 0.5)}, ${withAlpha(fixedColors.black, 0)})`
  },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: withAlpha(fixedColors.black, 0.4)
  },
  length: {
    position: 'absolute',
    left: space(2),
    bottom: space(1.5),
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1)
  },
  onPhoto: {
    color: fixedColors.white,
    textShadowColor: fixedColors.photoShadow,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1
  },
  veil: { backgroundColor: withAlpha(fixedColors.black, 0.5) },
  sticker: { width: STICKER, height: STICKER }
}))
