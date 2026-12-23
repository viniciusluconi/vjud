import { Stack, useRouter } from 'expo-router'
import { useRef, useState, type ReactNode } from 'react'
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { createStyles, space, withAlpha } from '@/theme'
import { fixedColors } from '@/theme/effects'
import { useArea } from '@/ui/area'
import { Screen } from '@/ui/Screen'
import { useMedia, type MediaItem } from './media'
import { MediaBar } from './MediaBar'
import { MediaCaption } from './MediaCaption'
import { MediaPage, Unavailable } from './MediaPage'
import { MediaStrip } from './MediaStrip'

const CLOSE_DISTANCE = 120
const CLOSE_VELOCITY = 900
/** How long the bars take to leave. */
const LEAVE_MS = 220

/** MediaScreen shows photos and videos over the whole screen: on black once nothing but the photo is seen. */
export function MediaScreen() {
  const styles = useStyles()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const { items, index: start } = useMedia()
  const pages = useRef<FlatList<MediaItem>>(null)
  const [index, setIndex] = useState(start)
  // A touch leaves only the photo on the screen, and another brings the rest back.
  const [alone, setAlone] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  // How far the picture was pulled down, to be closed.
  const pulled = useSharedValue(0)

  const close = () => router.back()
  const pull = Gesture.Pan()
    .enabled(!zoomed)
    .maxPointers(1)
    .activeOffsetY(12)
    .failOffsetY(-12)
    .failOffsetX([-12, 12])
    .onUpdate(({ translationY }) => pulled.set(Math.max(0, translationY)))
    .onEnd(({ translationY, velocityY }) => {
      if (translationY > CLOSE_DISTANCE || velocityY > CLOSE_VELOCITY) runOnJS(close)()
      else pulled.set(withTiming(0, { duration: 200 }))
    })
  const pageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: pulled.get() },
      { scale: Math.max(0.7, 1 - pulled.get() / (height * 1.5)) }
    ]
  }))

  const item = items[index]
  const hidden = zoomed || (alone && item?.kind === 'image')
  const blackStyle = useAnimatedStyle(() => ({
    opacity: withTiming(hidden ? 1 : 0, { duration: LEAVE_MS })
  }))

  return (
    <Screen
      background="background"
      header={
        <Bar edge="top" hidden={hidden} pulled={pulled}>
          <MediaBar item={item} onClose={close} />
        </Bar>
      }
      footer={
        item?.caption || items.length > 1 ? (
          <Bar edge="bottom" hidden={hidden} pulled={pulled}>
            <View style={{ paddingBottom: insets.bottom }} pointerEvents="box-none">
              {item?.caption ? <MediaCaption key={index} text={item.caption} /> : null}
              {items.length > 1 ? (
                <MediaStrip
                  items={items}
                  index={index}
                  onSelect={(at) => pages.current?.scrollToIndex({ index: at, animated: false })}
                />
              ) : null}
            </View>
          </Bar>
        ) : undefined
      }
    >
      <Stack.Screen options={{ statusBarHidden: hidden }} />
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.black, blackStyle]}
        pointerEvents="none"
      />
      <GestureDetector gesture={pull}>
        <Animated.View style={[StyleSheet.absoluteFill, pageStyle]}>
          <FlatList
            testID="midias"
            ref={pages}
            data={items}
            extraData={index}
            keyExtractor={({ path }, at) => `${at} ${path}`}
            horizontal
            scrollsToTop={false}
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={start}
            getItemLayout={(_, at) => ({ length: width, offset: width * at, index: at })}
            initialNumToRender={1}
            maxToRenderPerBatch={1}
            windowSize={3}
            scrollEventThrottle={16}
            onScroll={({ nativeEvent }) => {
              const at = Math.round(nativeEvent.contentOffset.x / width)
              if (at !== index && items[at]) {
                setIndex(at)
                setZoomed(false)
              }
            }}
            renderItem={({ item: shown, index: at }) => (
              <MediaPage
                item={shown}
                active={at === index}
                page={{ width, height }}
                onTap={() => setAlone(!alone)}
                onZoom={setZoomed}
              />
            )}
          />
        </Animated.View>
      </GestureDetector>
      {item ? null : <Unavailable />}
    </Screen>
  )
}

/** Bar leaves by its end of the screen and comes back, because glass may not fade. It also goes as the photo is pulled. */
function Bar({
  edge,
  hidden,
  pulled,
  children
}: {
  edge: 'top' | 'bottom'
  hidden: boolean
  pulled: SharedValue<number>
  children: ReactNode
}) {
  const styles = useStyles()
  const { [edge]: size } = useArea()
  const away = useDerivedValue(() => withTiming(hidden ? 1 : 0, { duration: LEAVE_MS }))
  const outwards = edge === 'top' ? -1 : 1
  const place = useAnimatedStyle(() => ({
    transform: [{ translateY: outwards * (away.get() * size + pulled.get()) }]
  }))
  return (
    <Animated.View
      style={[styles[edge], place]}
      pointerEvents={hidden ? 'none' : 'box-none'}
      accessibilityElementsHidden={hidden}
    >
      {children}
    </Animated.View>
  )
}

const useStyles = createStyles((colors) => {
  // The clock and the small photos are seen over a white page too.
  const shade = (to: string) =>
    `linear-gradient(${to}, ${withAlpha(colors.background, 0.75)}, ${withAlpha(colors.background, 0)})`
  return {
    black: { backgroundColor: fixedColors.black },
    top: { backgroundImage: shade('to bottom') },
    bottom: { paddingTop: space(3), backgroundImage: shade('to top') }
  }
})
