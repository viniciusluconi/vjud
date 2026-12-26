import { use, useEffect, useState } from 'react'
import { FlatList, Keyboard, Pressable, useWindowDimensions, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, space, type ColorName } from '@/theme'
import { shadows } from '@/theme/effects'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import type { FileSource } from './files'
import { Raised, useKeyboardHeight } from './raised'
import { COLUMNS, RecentPhoto, useRecentPhotos } from './RecentPhotos'
import type { Composer } from './useComposer'

export interface TrayActions {
  onChoose: (source: FileSource) => void
  /** No template goes by e-mail. */
  onTemplate?: () => void
}

export interface TrayItem {
  icon: IconName
  color: ColorName
  /** Short, to fit under the icon. */
  label: string
  /** All of it, for who does not see the icon. */
  name?: string
  disabled?: boolean
  onPress: () => void
}

/** fileItems are the ways to put a file in a message. */
export const fileItems = (onChoose: TrayActions['onChoose']): TrayItem[] => [
  {
    icon: 'photo-library-rounded',
    color: 'attachBlue',
    label: t('app.composer.photos'),
    name: t('conversation.attach.media'),
    onPress: () => onChoose('media')
  },
  {
    icon: 'photo-camera-rounded',
    color: 'attachPink',
    label: t('app.composer.camera'),
    onPress: () => onChoose('camera')
  },
  {
    icon: 'description-rounded',
    color: 'attachPurple',
    label: t('conversation.attach.document'),
    onPress: () => onChoose('document')
  },
  {
    icon: 'headphones-rounded',
    color: 'attachOrange',
    label: t('conversation.attach.audio'),
    onPress: () => onChoose('audio')
  }
]

/** templateItem sends a template approved by Meta, which goes when nothing else does. */
export const templateItem = (onTemplate: () => void): TrayItem => ({
  icon: 'chat-rounded',
  color: 'attachTeal',
  label: t('globals.terms.template', 1),
  name: t('globals.messages.sendTemplate'),
  onPress: onTemplate
})

/** itemsOf is everything a message to a contact may carry, and what else can be done from its field. */
export function itemsOf(
  { kind, canReply, canNote, isWhatsAppReply, generating, ...composer }: Composer,
  { onChoose, onTemplate }: TrayActions
): TrayItem[] {
  const isNote = kind === 'private_note'
  const items: (TrayItem | false)[] = [
    ...fileItems(onChoose),
    isWhatsAppReply && onTemplate !== undefined && templateItem(onTemplate),
    {
      icon: 'bolt-rounded',
      color: 'attachYellow',
      label: t('quickReply.title'),
      onPress: () => void composer.askMacro()
    },
    canReply &&
      canNote && {
        icon: isNote ? 'chat-bubble-rounded' : 'lock-rounded',
        color: isNote ? 'attachTeal' : 'attachGrey',
        label: isNote ? t('globals.terms.reply', 1) : t('globals.terms.privateNote', 1),
        disabled: generating,
        onPress: () => composer.switchTo(isNote ? 'reply' : 'private_note')
      },
    !isNote && {
      icon: 'auto-awesome-rounded',
      color: 'attachSky',
      label: t('app.composer.aiReply'),
      name: t('replyBox.generateReply'),
      disabled: generating,
      onPress: () => void composer.generate()
    }
  ]
  return items.filter((item) => item !== false)
}

/** As WhatsApp's comes up, measured in a recording of it. */
const rise = { mass: 1, stiffness: 270, damping: 33, overshootClamping: true }
const fall = { duration: 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77) }
/** The keyboard is out of sight before the tray comes. */
const KEYBOARD_LEAVES_MS = 230
/** The tray is out of sight before the keyboard is there. */
const underKeyboard = { duration: 200, easing: Easing.in(Easing.quad) }
/** It stays until the keyboard covered it. */
const toKeyboard = { duration: 450, easing: Easing.in(Easing.poly(12)) }

/** useTray opens the tray in the place of the keyboard, and closes it. */
export function useTray() {
  const { height: raised, closes } = use(Raised)
  const height = useKeyboardHeight()
  /** How far under its place the tray is, while the bar over it stays where it was. */
  const under = useSharedValue(0)
  const [state, setState] = useState<'open' | 'leaving' | null>(null)
  const open = state === 'open'
  /** `forKeyboard` keeps the place until the keyboard is there. */
  const hide = (forKeyboard = false) => {
    if (!open) return
    setState('leaving')
    if (forKeyboard) under.set(withTiming(height, underKeyboard))
    raised.set(
      withTiming(0, forKeyboard ? toKeyboard : fall, (ended) => {
        'worklet'
        if (ended) scheduleOnRN(setState, null)
      })
    )
  }
  useEffect(() => {
    closes(open ? () => hide() : null)
  })
  return {
    open,
    mounted: state !== null,
    show: () => {
      haptics.light()
      setState('open')
      if (Keyboard.isVisible()) {
        // One goes down, and then the other comes up. Nothing over them moves.
        raised.set(height)
        under.set(
          withSequence(
            withTiming(height, { duration: 0 }),
            withDelay(KEYBOARD_LEAVES_MS, withSpring(0, rise))
          )
        )
        Keyboard.dismiss()
      } else {
        under.set(0)
        raised.set(withSpring(height, rise))
      }
    },
    hide,
    height,
    raised,
    under
  }
}

/** What the longest word under an icon takes. */
const WORD = 76
/** Between it and the edges of the screen. */
const EDGE = 8
/** How far, or how fast, it is pulled down to close. */
const CLOSES_AT = 60
const CLOSES_FAST = 600

/** Tray is what the "+" beside the field shows, as WhatsApp's: what can be sent, and over the newest photos of the phone. */
export function Tray({
  items,
  tray: { open, height, raised, under, hide },
  onRecent
}: {
  items: TrayItem[]
  tray: ReturnType<typeof useTray>
  /** Takes a photo of the ones in sight. Without it there are none. */
  onRecent?: TrayActions['onChoose']
}) {
  const styles = useStyles()
  const { bottom } = useSafeAreaInsets()
  const { width, fontScale } = useWindowDimensions()
  const photos = useRecentPhotos(onRecent !== undefined)
  // Four in a line, or as many as the size of the iPhone's letters lets be read.
  const room = width / (WORD * Math.min(fontScale, MAX_FONT_SCALE))
  const itemWidth = `${100 / Math.min(4, Math.floor(room))}%` as const
  const cell = (width - 2 * EDGE - (COLUMNS - 1) * PHOTO_GAP) / COLUMNS

  const placed = useAnimatedStyle(() => ({ transform: [{ translateY: under.get() }] }))
  // The bar over it follows the finger too.
  const pull = usePanGesture({
    onUpdate: ({ translationY }) => {
      'worklet'
      raised.set(height - Math.max(0, translationY))
    },
    onDeactivate: ({ translationY, velocityY }) => {
      'worklet'
      if (translationY > CLOSES_AT || velocityY > CLOSES_FAST) scheduleOnRN(hide)
      else raised.set(withSpring(height, rise))
    }
  })

  return (
    <Animated.View
      style={[
        styles.tray,
        { height: height - EDGE },
        // Its corners go along with the ones of the screen.
        bottom > 0 && styles.round,
        placed
      ]}
      // On its way out nothing in it can be used.
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
    >
      <View style={[styles.inside, bottom > 0 && styles.round]}>
        <FlatList
          data={photos}
          numColumns={COLUMNS}
          keyExtractor={({ id }) => id}
          columnWrapperStyle={styles.photos}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
          // Only the conversation answers to a touch on the status bar.
          scrollsToTop={false}
          renderItem={({ item }) => (
            <RecentPhoto
              photo={item}
              size={cell}
              onPress={() => {
                hide()
                onRecent?.(item)
              }}
            />
          )}
          ListHeaderComponent={
            <View style={styles.grid}>
              {items.map(({ icon, color, label, name = label, disabled, onPress }) => (
                <Pressable
                  key={label}
                  onPress={() => {
                    hide()
                    onPress()
                  }}
                  disabled={disabled}
                  accessibilityRole="button"
                  accessibilityLabel={name}
                  accessibilityState={{ disabled }}
                  style={({ pressed }) => [
                    styles.item,
                    { width: itemWidth },
                    pressed && styles.pressed,
                    disabled && styles.disabled
                  ]}
                >
                  <View style={styles.button}>
                    <Icon name={icon} size={30} color={color} />
                  </View>
                  <Text
                    size="11"
                    align="center"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          }
        />
        <GestureDetector gesture={pull}>
          <View style={styles.handle} accessible={false}>
            <View style={styles.grabber} />
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  )
}

/** Between the photos. */
const PHOTO_GAP = 2

const useStyles = createStyles((colors) => ({
  // A card in the place of the iPhone's keyboard, with the conversation around it.
  tray: {
    position: 'absolute',
    top: '100%',
    left: EDGE,
    right: EDGE,
    borderRadius: 38,
    borderCurve: 'continuous',
    backgroundColor: colors.tray,
    boxShadow: shadows.menu
  },
  round: { borderBottomLeftRadius: 46, borderBottomRightRadius: 46 },
  inside: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 38,
    borderCurve: 'continuous'
  },
  content: { gap: PHOTO_GAP },
  photos: { gap: PHOTO_GAP },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: 23,
    paddingBottom: 21,
    paddingHorizontal: 5,
    rowGap: space(3)
  },
  item: { alignItems: 'center', gap: space(2), paddingHorizontal: 2 },
  button: {
    width: 58,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
    borderCurve: 'continuous',
    backgroundColor: colors.trayButton
  },
  // Over the start of the list, which also goes under it.
  handle: { position: 'absolute', top: 0, left: 0, right: 0, height: 22, alignItems: 'center' },
  grabber: {
    width: 57,
    height: 4,
    marginTop: 6,
    borderRadius: 2,
    backgroundColor: colors.grabber
  },
  pressed: { opacity: 0.5 },
  disabled: { opacity: 0.4 }
}))
