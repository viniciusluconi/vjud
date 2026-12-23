import { Image } from 'expo-image'
import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native'

import { fileSource } from '@/api/client'
import { useVideoPoster } from '@/features/atendimento/conversa/videoPoster'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, radius, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import type { MediaItem } from './media'

const TILE = 60
const STEP = TILE + space(2)

interface Props {
  items: MediaItem[]
  index: number
  onSelect: (index: number) => void
}

/** MediaStrip lists every photo and video at the foot of the viewer, with the one on the screen in the middle. */
export function MediaStrip({ items, index, onSelect }: Props) {
  const styles = useStyles()
  const { width } = useWindowDimensions()
  const list = useRef<FlatList<MediaItem>>(null)
  const [start] = useState(index)

  useEffect(() => {
    list.current?.scrollToIndex({ index, animated: true })
  }, [index])

  return (
    <View style={styles.strip}>
      <FlatList
        ref={list}
        data={items}
        extraData={index}
        keyExtractor={({ path }, at) => `${at} ${path}`}
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={t('conversation.mediaViewer.allMedia')}
        contentContainerStyle={[styles.tiles, { paddingHorizontal: (width - TILE) / 2 }]}
        initialScrollIndex={start}
        // Counted from the middle of the screen.
        getItemLayout={(_, at) => ({ length: STEP, offset: at * STEP, index: at })}
        renderItem={({ item, index: at }) => (
          <Pressable
            onPress={() => onSelect(at)}
            accessibilityRole="button"
            accessibilityState={{ selected: at === index }}
            accessibilityLabel={
              item.kind === 'video'
                ? t('conversation.media.playVideo')
                : t('conversation.media.openPhoto', { name: item.name })
            }
            style={[styles.tile, at === index && styles.current]}
          >
            {item.kind === 'video' ? <Film item={item} /> : <Photo item={item} />}
          </Pressable>
        )}
      />
    </View>
  )
}

function Photo({ item }: { item: MediaItem }) {
  const styles = useStyles()
  // Not every picture has a small one.
  const [whole, setWhole] = useState(!item.thumbnail)
  return (
    <Image
      source={fileSource(whole ? item.path : item.thumbnail!)}
      cachePolicy="memory"
      contentFit="cover"
      style={styles.picture}
      onError={() => setWhole(true)}
    />
  )
}

/** Film is the first frame of a video. */
function Film({ item }: { item: MediaItem }) {
  const styles = useStyles()
  const file = { uuid: '', url: item.path, name: item.name, content_type: '', size: 0 }
  const poster = useVideoPoster(file, true)
  return (
    <>
      <Image source={poster?.image} contentFit="cover" style={styles.picture} />
      <View style={styles.shade} />
      <Icon
        name="videocam-outline-rounded"
        size={14}
        tint={fixedColors.white}
        style={styles.video}
      />
    </>
  )
}

const useStyles = createStyles((colors) => ({
  strip: { borderTopWidth: 1, borderTopColor: colors.border },
  tiles: { alignItems: 'center', gap: space(2), height: 88 },
  tile: {
    width: TILE,
    height: TILE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    backgroundColor: colors.muted,
    overflow: 'hidden'
  },
  current: { borderWidth: 3, borderColor: colors.primary },
  picture: { width: '100%', height: '100%' },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 32,
    backgroundImage: `linear-gradient(to top, ${withAlpha(fixedColors.black, 0.5)}, ${withAlpha(fixedColors.black, 0)})`
  },
  video: { position: 'absolute', left: 6, bottom: 4 }
}))
