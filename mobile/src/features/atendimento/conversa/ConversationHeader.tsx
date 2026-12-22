import { router } from 'expo-router'
import { Pressable, View } from 'react-native'

import { api, currentConnection } from '@/api/client'
import type { Conversation, ConversationReadState } from '@/api/types/atendimento'
import { shareFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { formatPhone } from '@/lib/phone'
import { fullName } from '@/lib/text'
import { routes } from '@/navigation/routes'
import { events } from '@/realtime/events'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { IconButton } from '@/ui/Button'
import { Skeleton } from '@/ui/Card'
import { Header } from '@/ui/Header'
import { showMenu } from '@/ui/menus'
import { copyText } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import type { OpenConversation } from './context'

// The AI reads the whole conversation before it answers.
const SUMMARY_TIMEOUT = 120_000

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
  const name = fullName(known?.contact)
  const contact = detail?.contact
  const address =
    formatPhone(contact?.phone_number, contact?.phone_number_country_code) || contact?.email || ''
  const subtitle = typing ? t('globals.terms.typing').toLowerCase() : address

  const openMenu = (conversation: OpenConversation) =>
    showMenu({
      items: [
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
      leave="back"
      title={
        known ? (
          <Pressable
            onPress={() => router.push(routes.conversationDetails(known.uuid))}
            accessibilityRole="button"
            accessibilityLabel={[name, subtitle].filter(Boolean).join(', ')}
            accessibilityHint={t('conversation.sidebar.contactInfo')}
            style={({ pressed }) => [styles.contact, pressed && styles.pressed]}
          >
            <Avatar name={name} uri={known.contact.avatar_url} size={40} />
            <View style={styles.names}>
              <Text size="base" weight="semibold" numberOfLines={1} style={styles.name}>
                {name}
              </Text>
              {subtitle ? (
                <Text size="xs" color={typing ? 'primary' : 'mutedForeground'} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </Pressable>
        ) : loading ? (
          <View style={styles.contact}>
            <Skeleton style={styles.photo} />
            <Skeleton style={styles.line} />
          </View>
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

async function shareTranscript(uuid: string, reference: string) {
  try {
    await shareFile({
      name: t('app.thread.transcriptFile', { reference }),
      path: `/api/v1/conversations/${uuid}/transcript`
    })
  } catch (error) {
    toast.error(error)
  }
}

let summarizing = false

async function summarize(uuid: string) {
  if (summarizing) return
  summarizing = true
  toast.info(t('conversation.summarizing'))
  try {
    await api.post(
      '/api/v1/ai/summarize',
      { conversation_uuid: uuid },
      { timeout: SUMMARY_TIMEOUT }
    )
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
  contact: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(1) },
  pressed: { opacity: 0.6 },
  names: { flex: 1, minWidth: 0 },
  name: { lineHeight: 20 },
  photo: { width: 40, height: 40, borderRadius: 20 },
  line: { width: 160, height: 14 }
}))
