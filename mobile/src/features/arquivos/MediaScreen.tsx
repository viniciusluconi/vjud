import { differenceInCalendarDays } from 'date-fns'
import { Stack, useRouter } from 'expo-router'
import { Fragment, useEffect, useRef, useState } from 'react'
import { FlatList, Linking, StyleSheet, useWindowDimensions, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { readWhatsAppText } from '@/features/atendimento/conversa/whatsappFormat'
import { Runs } from '@/features/atendimento/conversa/WhatsAppText'
import { t } from '@/i18n'
import { clockTime, shortDay } from '@/lib/dates'
import { createStyles, FixedTheme, space, withAlpha } from '@/theme'
import { IconButton } from '@/ui/Button'
import { Screen } from '@/ui/Screen'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { saveToPhotos } from '../../../modules/visualizador'
import { downloadFile, shareLocalFile } from './files'
import { useMedia, type MediaItem } from './media'
import { MediaPage, Unavailable } from './MediaPage'
import { MediaStrip } from './MediaStrip'

/** MediaScreen shows photos and videos over the whole screen. It is always dark, whatever the app's theme. */
export const MediaScreen = () => (
  <FixedTheme scheme="dark">
    <Viewer />
  </FixedTheme>
)

const CLOSE_DISTANCE = 120
const CLOSE_VELOCITY = 900

function Viewer() {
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
  const [bars, setBars] = useState({ top: 0, bottom: 0 })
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
  const barsStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - pulled.get() / 100) }))

  const item = items[index]
  const hidden = zoomed || (alone && item?.kind === 'image')

  return (
    <Screen background="background">
      <Stack.Screen options={{ statusBarStyle: 'light', statusBarHidden: hidden }} />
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
                bars={bars}
                onTap={() => setAlone(!alone)}
                onZoom={setZoomed}
              />
            )}
          />
        </Animated.View>
      </GestureDetector>
      {item ? null : <Unavailable />}
      {hidden ? null : (
        <Animated.View
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(150)}
          style={StyleSheet.absoluteFill}
          pointerEvents="box-none"
        >
          <Animated.View style={[styles.bars, barsStyle]} pointerEvents="box-none">
            <TopBar
              item={item}
              onClose={close}
              onHeight={(top) => setBars((before) => ({ ...before, top }))}
            />
            <View
              style={[
                (item?.caption || items.length > 1) && styles.bar,
                { paddingBottom: insets.bottom }
              ]}
              onLayout={({ nativeEvent }) => {
                const { height: bottom } = nativeEvent.layout
                setBars((before) => ({ ...before, bottom }))
              }}
            >
              {item?.caption ? <Caption text={item.caption} /> : null}
              {items.length > 1 ? (
                <MediaStrip
                  items={items}
                  index={index}
                  onSelect={(at) => pages.current?.scrollToIndex({ index: at, animated: false })}
                />
              ) : null}
            </View>
          </Animated.View>
        </Animated.View>
      )}
    </Screen>
  )
}

/** Caption is what was written with the photo, with WhatsApp's formatting. */
function Caption({ text }: { text: string }) {
  const styles = useStyles()
  return (
    <Text align="center" numberOfLines={3} style={styles.caption}>
      {readWhatsAppText(text).map(({ runs }, index) => (
        <Fragment key={index}>
          {index ? '\n' : null}
          <Runs runs={runs} />
        </Fragment>
      ))}
    </Text>
  )
}

/** sentAt writes a date as WhatsApp does over a photo: "hoje às 14:50", "02/12/2026 às 14:50". */
function sentAt(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(date)) return date
  const days = differenceInCalendarDays(new Date(), date)
  const day =
    days <= 0
      ? t('globals.terms.today').toLowerCase()
      : days === 1
        ? t('globals.terms.yesterday').toLowerCase()
        : shortDay(date)
  return t('conversation.document.sentAt', { date: day, time: clockTime(date) })
}

function TopBar({
  item,
  onClose,
  onHeight
}: {
  item: MediaItem | undefined
  onClose: () => void
  onHeight: (height: number) => void
}) {
  const styles = useStyles()
  const insets = useSafeAreaInsets()
  const [busy, setBusy] = useState<'save' | 'share'>()
  const download = useRef<AbortController>(null)

  // The share sheet must not open over another screen, after the viewer is closed.
  useEffect(() => () => download.current?.abort(), [])

  const bring = async (what: 'save' | 'share', then: (file: string) => Promise<void>) => {
    if (!item) return
    const controller = new AbortController()
    download.current = controller
    setBusy(what)
    try {
      await then(await downloadFile(item, { signal: controller.signal }))
    } catch (error) {
      toast.error(error)
    } finally {
      setBusy(undefined)
    }
  }
  const save = async (file: string) => {
    const isVideo = item?.kind === 'video'
    if (await saveToPhotos(file, isVideo)) {
      toast.success(t(isVideo ? 'app.media.videoSaved' : 'app.media.photoSaved'))
    } else {
      toast.warning(t('app.media.notAllowed'), {
        label: t('app.action.openSettings'),
        onPress: () => void Linking.openSettings()
      })
    }
  }

  return (
    <View
      style={[styles.bar, styles.top, { paddingTop: insets.top }]}
      onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
    >
      <IconButton
        header
        icon="close-rounded"
        label={t('globals.messages.close')}
        onPress={onClose}
      />
      {item ? (
        <>
          <View style={styles.names}>
            <Text size="base" numberOfLines={1} accessibilityRole="header">
              {item.author || item.name}
            </Text>
            {item.date ? (
              <Text size="13" color="mutedForeground" numberOfLines={1}>
                {sentAt(item.date)}
              </Text>
            ) : null}
          </View>
          <IconButton
            header
            icon="download-rounded"
            label={t('app.media.save')}
            loading={busy === 'save'}
            disabled={busy !== undefined}
            onPress={() => void bring('save', save)}
          />
          <IconButton
            header
            icon="ios-share-rounded"
            label={t('app.file.share')}
            loading={busy === 'share'}
            disabled={busy !== undefined}
            onPress={() => void bring('share', shareLocalFile)}
          />
        </>
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  bars: { flex: 1, justifyContent: 'space-between' },
  bar: { backgroundColor: withAlpha(colors.background, 0.85) },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    paddingHorizontal: space(1),
    minHeight: 61
  },
  names: { flex: 1, minWidth: 0, paddingVertical: space(2) },
  caption: { padding: space(3) }
}))
