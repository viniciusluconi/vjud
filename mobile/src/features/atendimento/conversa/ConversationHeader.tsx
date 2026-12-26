import { router } from 'expo-router'

import { api, currentConnection } from '@/api/client'
import type { Conversation, ConversationReadState } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { digitsOf, fullName } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { events } from '@/realtime/events'
import { onSignOut } from '@/session'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { Skeleton } from '@/ui/Card'
import { Glass } from '@/ui/Glass'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { copyText } from '@/ui/rows'
import { toast } from '@/ui/toast'
import { shareTranscript } from '../actions'
import { AI_TIMEOUT } from '../compositor/ai'
import { addressOf } from '../labels'
import type { OpenConversation } from './context'
import { CAPSULE_PHOTO, NameCapsule } from './NameCapsule'

interface Props {
  known: OpenConversation | undefined
  detail: Conversation | undefined
  /** Nothing is known yet. */
  loading: boolean
  typing: boolean
  /** Before it leaves as not read, so nothing reads it again. */
  onLeaveUnread: () => void
}

/** ConversationHeader names the contact, and opens their details when it is touched. */
export function ConversationHeader({ known, detail, loading, typing, onLeaveUnread }: Props) {
  const styles = useStyles()
  const maySummarize = useCan('messages:write_private')
  const maySearch = useCan('messages:read')
  const name = fullName(known?.contact)
  const address = addressOf(detail)
  // Who has no name is already called by their number or e-mail.
  const isTheName =
    address === name || (digitsOf(name) !== '' && digitsOf(address) === digitsOf(name))
  const subtitle = typing ? t('globals.terms.typing').toLowerCase() : isTheName ? '' : address

  const openMenu = (conversation: OpenConversation) =>
    showMenu({
      items: [
        maySearch && {
          label: t('conversation.messageSearch.title'),
          icon: 'search-rounded',
          onPress: () => router.navigate(routes.conversationSearch(conversation.uuid))
        },
        {
          label: t('conversation.downloadTranscript'),
          icon: 'download-rounded',
          disabled: !detail,
          onPress: () => void shareTranscript(conversation.uuid, detail?.reference_number ?? '')
        },
        maySummarize && {
          label: t('conversation.summarize'),
          icon: 'auto-awesome-outline-rounded',
          onPress: () => void summarize(conversation.uuid)
        },
        'separator',
        {
          label: t('globals.messages.markAsUnread'),
          icon: 'drafts-outline-rounded',
          onPress: () => void markUnread(conversation.uuid, onLeaveUnread)
        },
        {
          label: t('globals.messages.copyLink'),
          icon: 'link-rounded',
          onPress: () =>
            void copyText(
              `${currentConnection().server}/inboxes/all/conversation/${conversation.uuid}`,
              t('globals.messages.copied')
            )
        }
      ]
    })

  return (
    <Header
      overThread
      leave="back"
      title={
        known ? (
          <NameCapsule
            photo={<Avatar name={name} uri={known.contact.avatar_url} size={CAPSULE_PHOTO} />}
            name={name}
            detail={subtitle}
            typing={typing}
            passing
            accessibilityHint={t('conversation.sidebar.contactInfo')}
            onPress={() => router.navigate(routes.conversationDetails(known.uuid))}
          />
        ) : loading ? (
          <Glass style={styles.capsule}>
            <Skeleton style={styles.photo} />
            <Skeleton style={styles.line} />
          </Glass>
        ) : (
          t('globals.terms.conversation', 1)
        )
      }
      actions={
        known ? (
          <IconButton
            header
            icon="more-horiz-rounded"
            label={t('globals.messages.moreActions')}
            onPress={() => void openMenu(known)}
          />
        ) : undefined
      }
    />
  )
}

let summarizing = false
onSignOut(() => {
  summarizing = false
})

async function summarize(uuid: string) {
  if (summarizing) return
  summarizing = true
  toast.info(t('conversation.summarizing'))
  try {
    await api.post('/api/v1/ai/summarize', { conversation_uuid: uuid }, { timeout: AI_TIMEOUT })
    toast.success(t('conversation.summarizeAdded'))
  } catch (error) {
    toast.error(error)
  } finally {
    summarizing = false
  }
}

async function markUnread(uuid: string, onDone: () => void) {
  try {
    const state = await api.put<ConversationReadState>(`/api/v1/conversations/${uuid}/mark-unread`)
    onDone()
    events.emit('conversation_read', { ...state })
    // Here, the next message would mark it as read again.
    router.back()
  } catch (error) {
    toast.error(error)
  }
}

const useStyles = createStyles(() => ({
  // The capsule while there is no name to write in it.
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    height: 44,
    paddingLeft: 4,
    paddingRight: space(4)
  },
  photo: { width: CAPSULE_PHOTO, height: CAPSULE_PHOTO, borderRadius: CAPSULE_PHOTO / 2 },
  line: { width: 120, height: 14 }
}))
