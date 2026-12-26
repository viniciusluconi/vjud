import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { useBackOnline } from '@/realtime/network'
import { formatDuration, isVideo } from '@/shared/atendimento'
import { createStyles, space, useTheme, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { Text } from '@/ui/Text'
import { fileKey, filePath, pictureSource, thumbnailPath, type FileLike } from './attachments'
import { AROUND_HOOK, bubble, TAIL, TAIL_BOX } from './Bubble'
import { useVideoPoster } from './videoPoster'

// The shapes a picture may have in a bubble: a taller one, or a flatter one, is cut.
const TALLEST = 3 / 4
const FLATTEST = 1.91
const GAP = 2
const ALBUM_TILES = 4
const STICKER = 132

export interface Box {
  width: number
  height: number
}

/** mediaBox is as wide as the bubble, in the picture's own shape. Until that is known it is a 4:3 frame. */
function mediaBox(ratio: number | undefined, width: number): Box {
  const shape = Math.min(Math.max(ratio || 4 / 3, TALLEST), FLATTEST)
  return { width, height: Math.round(width / shape) }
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
  return { box: mediaBox(ratios.get(key) ?? seen, room), onRatio }
}

/** albumTiles gives the size of each picture shown: two side by side, one over two, or four in a square. */
function albumTiles(files: FileLike[], width: number): Box[] {
  const half = (width - GAP) / 2
  const tall = Math.round(half * 1.3)
  if (files.length === 2) return files.map(() => ({ width: half, height: tall }))
  return files
    .slice(0, ALBUM_TILES)
    .map((_, index) =>
      files.length === 3 && index === 0 ? { width, height: tall } : { width: half, height: half }
    )
}

interface Props {
  files: FileLike[]
  box: Box
  onRatio: (ratio: number) => void
  /** The time goes over the last picture, which is darker at its corner for it. */
  shade?: boolean
  /** They are still leaving the phone. */
  sending?: boolean
  onOpen: (file: FileLike) => void
}

/** MediaGrid shows a message's photos and videos: one in its own shape, or several as an album. */
export function MediaGrid({ files, box, onRatio, shade, sending, onOpen }: Props) {
  const styles = useStyles()
  const [only] = files
  if (files.length === 1 && only) {
    return (
      <View style={box}>
        <Tile
          file={only}
          shade={shade}
          sending={sending}
          onRatio={onRatio}
          onPress={() => onOpen(only)}
        />
      </View>
    )
  }
  const tiles = albumTiles(files, box.width)
  return (
    <View style={[styles.album, { width: box.width }]}>
      {tiles.map((tile, index) => {
        const file = files[index]!
        return (
          <View key={fileKey(file)} style={tile}>
            <Tile
              file={file}
              shade={shade && index === tiles.length - 1}
              sending={sending}
              more={index === ALBUM_TILES - 1 ? files.length - ALBUM_TILES : 0}
              onPress={() => onOpen(file)}
            />
          </View>
        )
      })}
    </View>
  )
}

interface TileProps {
  file: FileLike
  shade?: boolean
  sending?: boolean
  /** How many more the album has. */
  more?: number
  onRatio?: (ratio: number) => void
  onPress: () => void
}

function Tile({ file, shade, sending, more = 0, onRatio, onPress }: TileProps) {
  const styles = useStyles()
  const path = filePath(file)
  /** The address of what could not be shown: one that comes from another is tried again. */
  const [failed, setFailed] = useState<string>()
  useBackOnline(() => setFailed(undefined))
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
      {failed === path ? (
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
            testID="foto"
            source={video ? poster?.image : pictureSource(path)}
            contentFit="cover"
            cachePolicy="memory"
            style={StyleSheet.absoluteFill}
            onLoad={({ source }) => {
              if (!video && source.height) onRatio?.(source.width / source.height)
            }}
            onError={() => setFailed(video ? undefined : path)}
          />
        </>
      )}
      {video ? <View style={styles.foot} /> : shade ? <View style={styles.corner} /> : null}
      {video && poster ? (
        <View style={styles.length}>
          <Icon name="smart-display-rounded" size={15} tint={fixedColors.white} />
          <Text size="12" tabular style={styles.onPhoto}>
            {formatDuration(poster.seconds)}
          </Text>
        </View>
      ) : null}
      {more > 0 ? (
        <View style={[styles.center, styles.veil]}>
          <Text size="2xl" style={styles.onPhoto}>{`+${more}`}</Text>
        </View>
      ) : sending || video ? (
        <View style={styles.center}>
          <View style={styles.play}>
            {sending ? (
              <ActivityIndicator color={fixedColors.white} />
            ) : (
              <Icon name="play-arrow-rounded" size={26} tint={fixedColors.white} />
            )}
          </View>
        </View>
      ) : null}
    </Pressable>
  )
}

/**
 * PhotoTail is the tail of a bubble that ends in a picture, which goes on in it. A picture cannot be cut along a
 * curve here: it is under the corner of the bubble, and what is around the hook is painted as the ground.
 */
export function PhotoTail({
  files,
  box,
  received
}: Pick<Props, 'files' | 'box'> & { received: boolean }) {
  const styles = useStyles()
  const { colors } = useTheme()
  const tiles = files.length > 1 ? albumTiles(files, box.width) : [box]
  // The one at the lower corner of its side.
  const at = received && tiles.length > 1 ? tiles.length - 2 : tiles.length - 1
  const file = files[at]!
  const poster = useVideoPoster(file, isVideo(file))
  return (
    <View style={[styles.tail, received ? styles.tailIn : styles.tailOut]} pointerEvents="none">
      <Image
        source={isVideo(file) ? poster?.image : pictureSource(filePath(file))}
        contentFit="cover"
        cachePolicy="memory"
        // Turned with the tail, so that the side of the picture beside it is the one it goes on from.
        style={[styles.beside, tiles[at], received && styles.turned]}
      />
      {received ? null : <View style={styles.dark} />}
      <Svg
        width={TAIL.width}
        height={TAIL.height}
        viewBox={TAIL_BOX}
        style={StyleSheet.absoluteFill}
      >
        <Path d={AROUND_HOOK} fillRule="evenodd" fill={colors.chatWallpaper} />
      </Svg>
    </View>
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

const dark = (alpha: number) => withAlpha(fixedColors.black, alpha)

const useStyles = createStyles((colors) => ({
  album: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { flex: 1, backgroundColor: withAlpha(colors.foreground, 0.1) },
  pressed: { opacity: 0.8 },
  failed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(1),
    padding: space(2)
  },
  // Behind the time: dark at the corner, and gone before the middle of the picture.
  corner: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: '62%',
    height: 64,
    backgroundImage: `linear-gradient(to top left, ${dark(0.6)}, ${dark(0)} 50%)`
  },
  foot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 48,
    backgroundImage: `linear-gradient(to top, ${dark(0.5)}, ${dark(0)})`
  },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 25,
    backgroundColor: dark(0.45)
  },
  length: {
    position: 'absolute',
    left: bubble.paddingHorizontal,
    bottom: 7,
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
  veil: { backgroundColor: dark(0.45) },
  tail: {
    position: 'absolute',
    bottom: 0,
    width: TAIL.width,
    height: TAIL.height,
    overflow: 'hidden'
  },
  tailIn: { left: -TAIL.outside, transform: [{ scaleX: -1 }] },
  tailOut: { right: -TAIL.outside },
  beside: { position: 'absolute', right: 0, bottom: 0 },
  turned: { transform: [{ scaleX: -1 }] },
  dark: { ...StyleSheet.absoluteFill, backgroundColor: dark(0.5) },
  sticker: { width: STICKER, height: STICKER }
}))
