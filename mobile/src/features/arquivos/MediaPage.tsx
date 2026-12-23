import { useEventListener } from 'expo'
import { Image } from 'expo-image'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useEffect, useState, type ComponentRef } from 'react'
import { Platform, ScrollView, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { runOnJS } from 'react-native-reanimated'

import { fileSource } from '@/api/client'
import { t } from '@/i18n'
import { useNetwork } from '@/realtime/network'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'
import { EmptyState } from '@/ui/states'
import type { MediaItem } from './media'

interface Size {
  width: number
  height: number
}

interface Props {
  item: MediaItem
  /** The one on the screen, and not the one beside it. */
  active: boolean
  page: Size
  /** How much of the page is under the bars. A video stays between them, because of its controls. */
  bars: { top: number; bottom: number }
  onTap: () => void
  onZoom: (zoomed: boolean) => void
}

/** MediaPage is a photo or a video, or a way to ask for it again. */
export function MediaPage(props: Props) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <View style={props.page}>
        <Unavailable onRetry={() => setFailed(false)} />
      </View>
    )
  }
  const fail = () => setFailed(true)
  return props.item.kind === 'video' ? (
    <Video {...props} onFail={fail} />
  ) : (
    <Photo {...props} onFail={fail} />
  )
}

/** Unavailable takes the place of what could not be shown. */
export function Unavailable({ onRetry }: { onRetry?: () => void }) {
  const online = useNetwork((state) => state.online)
  return (
    <View style={styles.center}>
      <EmptyState
        icon={online ? 'hide-image-outline-rounded' : 'wifi-off-rounded'}
        title={t(
          online
            ? 'conversation.document.previewUnavailable'
            : 'globals.messages.noInternetConnection'
        )}
        action={
          onRetry ? (
            <Button
              size="sm"
              variant="outline"
              label={t('viajud.action.tryAgain')}
              onPress={onRetry}
            />
          ) : undefined
        }
      />
    </View>
  )
}

/** fit is the size of a picture on the page: whole, and never larger than it is, as in the web. */
export function fit(picture: Size, page: Size): Size {
  if (!picture.width || !picture.height) return page
  const scale = Math.min(1, page.width / picture.width, page.height / picture.height)
  return { width: picture.width * scale, height: picture.height * scale }
}

const MAX_ZOOM = 5
const TAP_ZOOM = 2.5
// Only the iPhone's own scroll view zooms and keeps a small picture in the middle.
const canZoom = Platform.OS === 'ios'

function Photo({ item, active, page, onTap, onZoom, onFail }: Props & { onFail: () => void }) {
  const [scroll, setScroll] = useState<ComponentRef<typeof ScrollView> | null>(null)
  const [size, setSize] = useState(page)
  const [enlarged, setEnlarged] = useState(false)
  const [loading, setLoading] = useState(true)

  // Whoever comes back to a photo sees it whole again.
  useEffect(() => {
    if (!active && enlarged) {
      scroll?.scrollResponderZoomTo({ x: 0, y: 0, ...size, animated: false })
    }
  }, [active, enlarged, scroll, size])

  /** zoomAt brings closer the place that was touched, or shows the whole photo again. */
  const zoomAt = (x: number, y: number) => {
    if (!canZoom) return
    const width = page.width / TAP_ZOOM
    const height = page.height / TAP_ZOOM
    const place = {
      x: x - (page.width - size.width) / 2 - width / 2,
      y: y - (page.height - size.height) / 2 - height / 2,
      width,
      height
    }
    const whole = { x: 0, y: 0, ...size }
    scroll?.scrollResponderZoomTo({ ...(enlarged ? whole : place), animated: true })
  }

  const twice = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(250)
    .onEnd(({ x, y }) => runOnJS(zoomAt)(x, y))
  const once = Gesture.Tap().onEnd(() => runOnJS(onTap)())

  return (
    <GestureDetector gesture={Gesture.Exclusive(twice, once)}>
      <View style={page}>
        <ScrollView
          ref={setScroll}
          style={page}
          contentContainerStyle={size}
          centerContent
          maximumZoomScale={MAX_ZOOM}
          contentInsetAdjustmentBehavior="never"
          // While it fits, a finger going down closes the viewer.
          alwaysBounceVertical={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => {
            const now = (nativeEvent.zoomScale ?? 1) > 1.01
            if (now === enlarged) return
            setEnlarged(now)
            if (active) onZoom(now)
          }}
        >
          {loading && item.thumbnail ? (
            <Image
              source={fileSource(item.thumbnail)}
              contentFit="contain"
              // The `placeholder` of the picture below would be kept on the phone.
              cachePolicy="memory"
              style={[StyleSheet.absoluteFill, size]}
            />
          ) : null}
          <Image
            source={fileSource(item.path)}
            contentFit="contain"
            // Photos of clients never stay on the phone.
            cachePolicy="memory"
            // With all its points, to be read up close.
            allowDownscaling={false}
            style={size}
            accessible
            accessibilityRole="image"
            accessibilityLabel={item.name || t('conversation.media.image')}
            onLoad={({ source }) => {
              setLoading(false)
              if (canZoom) setSize(fit(source, page))
            }}
            onError={onFail}
          />
        </ScrollView>
        {loading ? (
          <View style={styles.waiting} pointerEvents="none">
            <Spinner size={28} color="mutedForeground" />
          </View>
        ) : null}
      </View>
    </GestureDetector>
  )
}

function Video({ item, active, page, bars, onFail }: Props & { onFail: () => void }) {
  const player = useVideoPlayer(fileSource(item.path))
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'error') onFail()
  })
  useEffect(() => {
    if (active) player.play()
    else player.pause()
  }, [active, player])
  return (
    <View style={[page, { paddingTop: bars.top, paddingBottom: bars.bottom }]}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        allowsPictureInPicture={false}
        accessibilityLabel={item.name || t('conversation.media.video')}
        style={styles.fill}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  waiting: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' }
})
