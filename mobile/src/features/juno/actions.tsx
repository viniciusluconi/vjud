import { useState } from 'react'

import type { JunoMessage } from '@/api/types/juno'
import { shareBytes } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { CheckLine } from '@/ui/controls'
import { Dialog } from '@/ui/Dialog'
import { confirm } from '@/ui/menus'
import { present, type OverlayProps } from '@/ui/overlay'
import { copyText } from '@/ui/rows'
import { toast } from '@/ui/toast'
import type { Lifted } from '../atendimento/conversa/context'
import { showBubbleMenu, type MenuRow } from '../atendimento/conversa/MessageMenu'
import { pickEmoji } from '../atendimento/conversa/pickEmoji'
import { clear, everything, mark, remove } from './chat'
import { discardDraft, setReplyTo } from './draft'
import { exportText, isMine, quoteOf, textOf } from './messages'

// What the person does to the conversation with Juno and to each of its messages, from any of its screens.

/** attempt does something and says when it fails. False then. */
async function attempt(action: () => Promise<unknown>) {
  try {
    await action()
    return true
  } catch (error) {
    toast.error(error)
    return false
  }
}

// ---------------------------------------------------------------- messages

export const putMark = (message: JunoMessage, marks: Parameters<typeof mark>[1]) =>
  attempt(() => mark(message, marks))

/** starAll puts a star on every one of them. */
export const starAll = (messages: JunoMessage[]) =>
  attempt(() =>
    Promise.all(
      messages.filter(({ starred }) => !starred).map((message) => mark(message, { starred: true }))
    )
  )

/** copyAll copies one message, or several as an exported conversation has them. */
export const copyAll = (messages: JunoMessage[]) =>
  copyText(
    messages.length === 1 ? textOf(messages[0]!) : exportText(messages),
    t('globals.messages.copied')
  )

/** askToRemove deletes messages, once the person is sure. False when they stay. */
export async function askToRemove(messages: JunoMessage[]) {
  const count = messages.length
  const sure = await confirm({
    title: t('juno.deleteTitle', { count }, count),
    description: t('juno.deleteDescription'),
    action: t('globals.messages.delete'),
    variant: 'destructive'
  })
  return sure && attempt(() => remove(messages.map(({ uuid }) => uuid)))
}

type MessageAction = 'reply' | 'copy' | 'star' | 'good' | 'bad' | 'select' | 'delete'

/** openMessageMenu shows what can be done to a message beside its bubble, and does what is chosen. */
export async function openMessageMenu(
  message: JunoMessage,
  lifted: Lifted,
  onSelect: (message: JunoMessage) => void
) {
  const { starred, feedback, reaction } = message
  const mine = isMine(message)
  const rows: (MenuRow<MessageAction> | false)[] = [
    { action: 'reply', label: t('conversation.message.reply'), icon: 'reply-rounded' },
    textOf(message) !== '' && {
      action: 'copy',
      label: t('globals.terms.copy'),
      icon: 'content-copy-outline-rounded'
    },
    {
      action: 'star',
      label: t(starred ? 'juno.unstar' : 'juno.star'),
      icon: starred ? 'star-rounded' : 'star-outline-rounded'
    },
    !mine && {
      action: 'good',
      label: t('juno.goodAnswer'),
      icon: feedback === 'good' ? 'thumb-up-rounded' : 'thumb-up-outline-rounded'
    },
    !mine && {
      action: 'bad',
      label: t('juno.badAnswer'),
      icon: feedback === 'bad' ? 'thumb-down-rounded' : 'thumb-down-outline-rounded'
    },
    { action: 'select', label: t('globals.terms.select'), icon: 'check-box-outline-rounded' },
    {
      action: 'delete',
      label: t('globals.messages.delete'),
      icon: 'delete-outline-rounded',
      destructive: true,
      apart: true
    }
  ]
  const choice = await showBubbleMenu<MessageAction>({
    lifted,
    sent: mine,
    rows: rows.filter((row) => row !== false),
    reacts: true,
    current: reaction,
    staying: ['copy', 'star', 'good', 'bad']
  })
  if (!choice) return
  if ('emoji' in choice) return void putMark(message, { reaction: choice.emoji })
  switch (choice.action) {
    case 'react': {
      const emoji = await pickEmoji()
      return void (emoji && putMark(message, { reaction: emoji }))
    }
    case 'reply':
      return setReplyTo(quoteOf(message))
    case 'copy':
      return void copyAll([message])
    case 'star':
      return void putMark(message, { starred: !starred })
    case 'good':
    case 'bad':
      // The one that was already given is taken back.
      return void putMark(message, { feedback: feedback === choice.action ? '' : choice.action })
    case 'select':
      return onSelect(message)
    case 'delete':
      return void askToRemove([message])
  }
}

// ---------------------------------------------------------------- the whole conversation

/** exportChat gives the whole conversation as a text, in the share sheet. */
export const exportChat = () =>
  attempt(async () => {
    const text = exportText(await everything())
    await shareBytes(new TextEncoder().encode(text), `${t('juno.exportName')}.txt`)
  })

/** askToClear deletes every message, or the ones without a star. False when they stay. */
export async function askToClear() {
  haptics.light()
  const keep = await present<'starred' | 'none'>((overlay) => <ClearBox {...overlay} />)
  return keep !== undefined && attempt(() => clear(keep === 'starred'))
}

function ClearBox({ visible, close, onClosed }: OverlayProps<'starred' | 'none'>) {
  const [keeps, setKeeps] = useState(true)
  return (
    <Dialog
      visible={visible}
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('juno.clearTitle')}
      description={t('juno.clearDescription')}
      action={{
        label: t('juno.clear'),
        variant: 'destructive',
        onPress: () => close(keeps ? 'starred' : 'none')
      }}
      cancel={{ label: t('globals.messages.cancel'), onPress: () => close() }}
    >
      <CheckLine checked={keeps} onChange={setKeeps} label={t('juno.keepStarred')} />
    </Dialog>
  )
}

/** askToDeleteChat deletes the conversation, which leaves the list, with what was being written. False when it stays. */
export async function askToDeleteChat() {
  const sure = await confirm({
    title: t('conversation.deleteChatTitle'),
    description: t('juno.deleteChatDescription'),
    action: t('conversation.deleteChat'),
    variant: 'destructive'
  })
  if (!sure || !(await attempt(() => clear()))) return false
  discardDraft()
  return true
}
