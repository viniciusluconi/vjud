import { use, useEffect, useState } from 'react'
import { Keyboard, Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import { Easing, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, space, type ColorName } from '@/theme'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import type { FileSource } from './files'
import { Raised, useKeyboardHeight } from './raised'
import type { Composer } from './useComposer'

export interface TrayActions {
  onChoose: (source: FileSource) => void
  /** An e-mail has neither: it is always written in the full editor, and no template goes by it. */
  onTemplate?: () => void
  onExpand?: () => void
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
    icon: 'draft-rounded',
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
  { onChoose, onTemplate, onExpand }: TrayActions
): TrayItem[] {
  const isNote = kind === 'private_note'
  const items: (TrayItem | false)[] = [
    ...fileItems(onChoose),
    isWhatsAppReply && onTemplate !== undefined && templateItem(onTemplate),
    {
      icon: 'bolt-rounded',
      color: 'attachYellow',
      label: t('globals.terms.macro', 1),
      name: t('actions.applyMacro'),
      onPress: () => void composer.askMacro()
    },
    canReply &&
      canNote && {
        icon: isNote ? 'chat-bubble-rounded' : 'lock-rounded',
        color: isNote ? 'attachTeal' : 'warning',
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
    },
    onExpand !== undefined && {
      icon: 'open-in-full-rounded',
      color: 'mutedForeground',
      label: t('globals.terms.expand'),
      onPress: onExpand
    }
  ]
  return items.filter((item) => item !== false)
}

const rise = { duration: 250, easing: Easing.bezier(0.17, 0.59, 0.4, 0.77) }
/** It stays until the keyboard covered it. */
const toKeyboard = { duration: 450, easing: Easing.in(Easing.poly(12)) }

/** useTray opens the tray in the place of the keyboard, and closes it. */
export function useTray() {
  const { height: raised, closes } = use(Raised)
  const height = useKeyboardHeight()
  const [state, setState] = useState<'open' | 'leaving' | null>(null)
  const open = state === 'open'
  /** `forKeyboard` keeps the place until the keyboard is there. */
  const hide = (forKeyboard = false) => {
    if (!open) return
    setState('leaving')
    raised.set(
      withTiming(0, forKeyboard ? toKeyboard : rise, (ended) => {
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
      // The keyboard goes away behind it, and nothing over them moves.
      raised.set(Keyboard.isVisible() ? height : withTiming(height, rise))
      Keyboard.dismiss()
    },
    hide
  }
}

/** What the longest word under an icon takes. */
const WORD = 76
const CIRCLE = 60

/** Tray is what the "+" beside the field shows, as WhatsApp's. */
export function Tray({
  items,
  leaving,
  onClose
}: {
  items: TrayItem[]
  /** It is on its way out: nothing in it can be used. */
  leaving: boolean
  onClose: () => void
}) {
  const styles = useStyles()
  const { bottom } = useSafeAreaInsets()
  const { width, fontScale } = useWindowDimensions()
  const height = useKeyboardHeight()
  // Four in a line, or as many as the size of the iPhone's letters lets be read.
  const room = width / (WORD * Math.min(fontScale, MAX_FONT_SCALE))
  const itemWidth = `${100 / Math.min(4, Math.floor(room))}%` as const
  return (
    <View
      style={[styles.tray, { height }]}
      pointerEvents={leaving ? 'none' : 'auto'}
      accessibilityElementsHidden={leaving}
    >
      <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: bottom + space(4) }]}>
        {items.map(({ icon, color, label, name = label, disabled, onPress }) => (
          <Pressable
            key={label}
            onPress={() => {
              onClose()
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
            <View style={styles.circle}>
              <Icon name={icon} size={34} color={color} />
            </View>
            <Text size="xs" align="center" numberOfLines={2}>
              {label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const useStyles = createStyles((colors, { scheme }) => ({
  // It takes the place of the iPhone's keyboard, with its corners, and nothing is seen through it.
  tray: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    overflow: 'hidden',
    borderTopLeftRadius: 27,
    borderTopRightRadius: 27,
    borderCurve: 'continuous',
    backgroundColor: scheme === 'dark' ? colors.card : colors.page
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingTop: space(6), rowGap: 22 },
  item: { alignItems: 'center', gap: 9, paddingHorizontal: 2 },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: CIRCLE / 2,
    backgroundColor: scheme === 'dark' ? colors.accent : colors.card
  },
  pressed: { opacity: 0.5 },
  disabled: { opacity: 0.4 }
}))
