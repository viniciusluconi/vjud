import { Pressable, useWindowDimensions, View } from 'react-native'

import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { haptics } from '@/lib/haptics'
import { createStyles, greyFill, space, type ColorName } from '@/theme'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { SheetScroll } from '@/ui/SheetFrame'
import { MAX_FONT_SCALE, Text } from '@/ui/Text'
import type { FileSource } from './files'
import type { Composer } from './useComposer'

export interface TrayActions {
  onChoose: (source: FileSource) => void
  /** An e-mail has neither: it is always written in the full editor, and no template goes by it. */
  onTemplate?: () => void
  onExpand?: () => void
}

interface Item {
  icon: IconName
  color: ColorName
  /** Short, to fit under the icon. */
  label: string
  /** All of it, for who does not see the icon. */
  name?: string
  disabled?: boolean
  onPress: () => void
}

/** openTray shows everything a message may carry, and what else can be done from the field, as WhatsApp's "+" does. */
export async function openTray(composer: Composer, actions: TrayActions) {
  haptics.light()
  const items = itemsOf(composer, actions).filter((item) => item !== false)
  const chosen = await present<Item>((overlay) => <Tray {...overlay} items={items} />)
  chosen?.onPress()
}

function itemsOf(
  { kind, canReply, canNote, isWhatsAppReply, generating, ...composer }: Composer,
  { onChoose, onTemplate, onExpand }: TrayActions
): (Item | false)[] {
  const isNote = kind === 'private_note'
  return [
    {
      icon: 'photo-library-rounded',
      color: 'primary',
      label: t('app.composer.photos'),
      name: t('conversation.attach.media'),
      onPress: () => onChoose('media')
    },
    {
      icon: 'photo-camera-rounded',
      color: 'foreground',
      label: t('app.composer.camera'),
      onPress: () => onChoose('camera')
    },
    {
      icon: 'draft-rounded',
      color: 'avatarSkyBlueContent',
      label: t('conversation.attach.document'),
      onPress: () => onChoose('document')
    },
    {
      icon: 'headphones-outline-rounded',
      color: 'avatarOrangeContent',
      label: t('conversation.attach.audio'),
      onPress: () => onChoose('audio')
    },
    isWhatsAppReply &&
      onTemplate !== undefined && {
        icon: 'chat-rounded',
        color: 'avatarGreenContent',
        label: t('globals.terms.template', 1),
        name: t('globals.messages.sendTemplate'),
        onPress: onTemplate
      },
    {
      icon: 'bolt-rounded',
      color: 'avatarYellowContent',
      label: t('globals.terms.macro', 1),
      name: t('actions.applyMacro'),
      onPress: () => void composer.askMacro()
    },
    canReply &&
      canNote && {
        icon: isNote ? 'chat-bubble-rounded' : 'lock-rounded',
        color: isNote ? 'primary' : 'warning',
        label: isNote ? t('globals.terms.reply', 1) : t('globals.terms.privateNote', 1),
        disabled: generating,
        onPress: () => composer.switchTo(isNote ? 'reply' : 'private_note')
      },
    !isNote && {
      icon: 'auto-awesome-outline-rounded',
      color: 'avatarPurpleContent',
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
}

/** What the longest word under an icon takes, and what stays at the sides of them all. */
const WORD = 70
const SIDES = 20

function Tray({ visible, close, onClosed, items }: OverlayProps<Item> & { items: Item[] }) {
  const styles = useStyles()
  const { width, fontScale } = useWindowDimensions()
  // Four in a line, or as many as the size of the iPhone's letters lets be read.
  const room = (width - SIDES) / (WORD * Math.min(fontScale, MAX_FONT_SCALE))
  const itemWidth = `${100 / Math.min(4, Math.floor(room))}%` as const
  return (
    <Sheet
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('globals.messages.add')}
    >
      <SheetScroll contentContainerStyle={styles.grid}>
        {items.map((item) => {
          const { icon, color, label, name = label, disabled } = item
          return (
            <Pressable
              key={label}
              onPress={() => close(item)}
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
              <View style={styles.capsule}>
                <Icon name={icon} size={26} color={color} />
              </View>
              <Text size="12" align="center" numberOfLines={2}>
                {label}
              </Text>
            </Pressable>
          )
        })}
      </SheetScroll>
    </Sheet>
  )
}

const useStyles = createStyles((colors) => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space(1), rowGap: 10 },
  item: { alignItems: 'center', gap: space(2), paddingHorizontal: space(1) },
  capsule: {
    width: 57,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 19,
    backgroundColor: greyFill(colors)
  },
  pressed: { opacity: 0.5 },
  disabled: { opacity: 0.4 }
}))
