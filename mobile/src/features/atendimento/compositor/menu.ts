import { t } from '@/i18n'
import { showMenu } from '@/ui/menus'
import type { FileSource } from './files'

/** chooseSource asks where the files of the message are, in the iPhone's menu. */
export const chooseSource = (onChoose: (source: FileSource) => void) =>
  showMenu({
    title: t('globals.messages.attachFile'),
    items: [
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
  })
