import { router } from 'expo-router'

import type { SharedItem } from '@/api/types/atendimento'
import { openFile, shareFile } from '@/features/arquivos/files'
import { openMedia } from '@/features/arquivos/media'
import { copyPhoto, savePhotos } from '@/features/arquivos/photos'
import { t } from '@/i18n'
import { openLink } from '@/navigation/links'
import { routes } from '@/navigation/routes'
import { capabilitiesOf, isPicture, isVideo, messageOfItem } from '@/shared/atendimento'
import type { MenuItem } from '@/ui/menus'
import { copyText } from '@/ui/rows'
import { toast } from '@/ui/toast'
import { quoteInReply } from '../atendimento/compositor/drafts'
import { filePath, isMedia, type FileLike } from '../atendimento/conversa/attachments'
import { forwardMessages } from '../atendimento/conversa/ForwardSheet'
import { quoteOf } from '../atendimento/conversa/messageActions'
import { mediaItem } from '../atendimento/detalhes/openShared'

// What is done to a photo, a document or a link of the list of all conversations.

export type FileItem = Extract<SharedItem, { attachment: object }>

const isFile = (item: SharedItem): item is FileItem => item.attachment !== undefined
const serverFile = (file: FileLike) => ({ name: file.name, path: filePath(file) })

/** attempt does something and says when it fails. False then. */
async function attempt(action: () => Promise<unknown>) {
  try {
    return (await action()) !== false
  } catch (error) {
    toast.error(error)
    return false
  }
}

/** goTo opens the conversation at the message it came in. */
export const goTo = (item: SharedItem) =>
  router.navigate(routes.conversation(item.conversation_uuid, item.message_uuid))

/** openItem opens a link, a document, or a photo with the others of the list around it, oldest first. */
export function openItem(item: SharedItem, listed: SharedItem[]) {
  if (!isFile(item)) return void openLink(item.url)
  if (!isMedia(item.attachment)) return openFile(serverFile(item.attachment))
  const gallery = listed
    .filter(isFile)
    .toSorted((one, other) => Date.parse(one.created_at) - Date.parse(other.created_at))
  openMedia(gallery.map(mediaItem), gallery.indexOf(item))
}

/** answerTo opens the conversation with the message quoted in the field. */
const answerTo = (item: SharedItem) =>
  attempt(async () => {
    // Only WhatsApp takes an answer that quotes a message.
    const conversation = { uuid: item.conversation_uuid, inbox_channel: 'whatsapp' as const }
    await quoteInReply(conversation, quoteOf(messageOfItem(item)))
    router.navigate(routes.conversation(item.conversation_uuid))
  })

/** saveAll puts photos and videos in the iPhone's Photos. False when it could not. */
export const saveAll = (items: SharedItem[]) =>
  attempt(() => savePhotos(items.filter(isFile).map(mediaItem)))

/** shareAll opens the share sheet for each file, one after the other: the iPhone takes one at a time. */
export const shareAll = (items: SharedItem[]) =>
  attempt(async () => {
    for (const { attachment } of items.filter(isFile)) await shareFile(serverFile(attachment))
  })

/** copyAll copies a picture, or links, each in its own line. */
export const copyAll = (items: SharedItem[]) =>
  attempt(async () => {
    const [first] = items
    if (first && isFile(first)) return copyPhoto(serverFile(first.attachment))
    return copyText(items.map(({ url }) => url).join('\n'), t('globals.messages.copied'))
  })

/** forwardAll sends the messages they came in to other conversations. True when they went out. */
export const forwardAll = (items: SharedItem[]) =>
  forwardMessages(
    items.map((item) => ({
      message: messageOfItem(item),
      conversation: {
        uuid: item.conversation_uuid,
        contact: { first_name: item.contact_name, last_name: '', avatar_url: null }
      }
    }))
  )

/** menuOf is what may be done to one of them. */
export function menuOf(item: SharedItem, canWrite: boolean, onSelect: () => void) {
  const { reply, forward } = capabilitiesOf(item, canWrite)
  const file = item.attachment
  const entries: (MenuItem | false | 'separator')[] = [
    { label: t('globals.terms.select'), icon: 'check-box-outline-rounded', onPress: onSelect },
    'separator',
    {
      label: t('conversation.document.goToMessage'),
      icon: 'chat-bubble-outline-rounded',
      onPress: () => goTo(item)
    },
    reply && {
      label: t('conversation.message.reply'),
      icon: 'reply-rounded',
      onPress: () => void answerTo(item)
    },
    file !== undefined &&
      (isPicture(file) || isVideo(file)) && {
        label: t('app.media.save'),
        icon: 'download-rounded',
        onPress: () => void saveAll([item])
      },
    file !== undefined && {
      label: t('app.file.share'),
      icon: 'ios-share-rounded',
      onPress: () => void shareAll([item])
    },
    (!file || isPicture(file)) && {
      label: t('globals.terms.copy'),
      icon: 'content-copy-outline-rounded',
      onPress: () => void copyAll([item])
    },
    forward && {
      label: t('conversation.message.forward'),
      icon: 'forward-rounded',
      onPress: () => void forwardAll([item])
    }
  ]
  return entries
}
