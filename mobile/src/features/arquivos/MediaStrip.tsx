import { Image } from 'expo-image'
import { useEffect, useRef, useState } from 'react'
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native'

import { fileSource } from '@/api/client'
import { useVideoPoster } from '@/features/atendimento/conversa/videoPoster'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { createStyles, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import type { MediaItem } from './media'

const TILE = 37
const GAP = space(1.5)
const STEP = TILE + GAP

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
          hitSlop={{ top: space(2), bottom: space(2) }}
          accessibilityRole="button"
          accessibilityState={{ selected: at === index }}
          accessibilityLabel={
            item.kind === 'video'
              ? t('conversation.media.playVideo')
              : t('conversation.media.openPhoto', { name: item.name })
          }
          style={[styles.tile, at === index && styles.current]}
        >
          <View style={[styles.picture, at !== index && styles.dimmed]}>
            {item.kind === 'video' ? <Film item={item} /> : <Photo item={item} />}
          </View>
        </Pressable>
      )}
    />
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
      <View style={styles.play}>
        <Icon name="play-arrow-rounded" size={18} tint={fixedColors.white} />
      </View>
    </>
  )
}

const useStyles = createStyles((colors) => ({
  tiles: { alignItems: 'center', gap: GAP, height: TILE + space(4) },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: 8,
    borderCurve: 'continuous',
    backgroundColor: colors.background,
    overflow: 'hidden'
  },
  current: { borderWidth: 2, borderColor: colors.foreground },
  picture: { width: '100%', height: '100%' },
  // Over the dark of its tile, which is seen on a white page too.
  dimmed: { opacity: 0.6 },
  play: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: withAlpha(fixedColors.black, 0.3)
  }
}))
