import { t } from '@/i18n'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'
import { showMenu, type MenuItem } from '@/ui/menus'
import type { FileSource } from './files'
import type { Composer } from './useComposer'

export interface MenuActions {
  onChoose: (source: FileSource) => void
  onTemplate: () => void
  onExpand: () => void
}

const sources = (onChoose: MenuActions['onChoose']): MenuItem[] => [
  {
    icon: 'photo-camera-outline-rounded',
    label: t('app.composer.camera'),
    onPress: () => onChoose('camera')
  },
  {
    icon: 'photo-library-outline-rounded',
    label: t('conversation.attach.media'),
    onPress: () => onChoose('media')
  },
  {
    icon: 'description-outline-rounded',
    label: t('conversation.attach.document'),
    onPress: () => onChoose('document')
  },
  {
    icon: 'headphones-outline-rounded',
    label: t('conversation.attach.audio'),
    onPress: () => onChoose('audio')
  }
]

/** chooseSource asks where the files of the message are. */
export const chooseSource = (onChoose: MenuActions['onChoose']) =>
  showMenu({ title: t('globals.messages.attachFile'), items: sources(onChoose) })

/** openPlusMenu is everything a message may carry, and what else can be done from the field. */
export function openPlusMenu(composer: Composer, { onChoose, onTemplate, onExpand }: MenuActions) {
  const { kind, canReply, canNote, isWhatsAppReply, generating, switchTo } = composer
  const isNote = kind === 'private_note'
  return showMenu({
    items: [
      ...sources(onChoose),
      'separator',
      isWhatsAppReply && {
        leading: <WhatsAppIcon size={20} color="mutedForeground" />,
        label: t('globals.messages.sendTemplate'),
        onPress: onTemplate
      },
      {
        icon: 'bolt-outline-rounded',
        label: t('actions.applyMacro'),
        onPress: () => void composer.askMacro()
      },
      !isNote && {
        icon: 'auto-awesome-outline-rounded',
        label: t('replyBox.generateReply'),
        disabled: generating,
        onPress: () => void composer.generate()
      },
      'separator',
      canReply &&
        canNote && {
          icon: isNote ? 'chat-bubble-outline-rounded' : 'sticky-note-2-outline-rounded',
          label: isNote ? t('globals.terms.reply', 1) : t('globals.terms.privateNote', 1),
          disabled: generating,
          onPress: () => switchTo(isNote ? 'reply' : 'private_note')
        },
      {
        icon: 'open-in-full-outline-rounded',
        label: t('globals.terms.expand'),
        onPress: onExpand
      }
    ]
  })
}
