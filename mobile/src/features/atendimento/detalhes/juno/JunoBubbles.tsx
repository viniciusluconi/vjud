import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'

import { tellFailure } from '@/api/failure'
import type { CopilotMessage, ToolApproval, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { personColor } from '@/lib/avatar'
import { routes } from '@/navigation/routes'
import { useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { useAnnounce } from '@/ui/announce'
import { htmlToText, RichText } from '@/ui/RichText'
import { copyText } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { insertIntoReply } from '../../compositor/drafts'
import { ToolRequest } from '../../compositor/ToolApprovalBox'
import { bubble, Bubble, columnWidth, GAPS } from '../../conversa/Bubble'
import { BubbleButton } from '../../conversa/BubbleButton'
import { TypingBubble } from '../../conversa/TypingBubble'
import { conversationKeys, knownConversation } from '../../queries'
import { addAsNote, decide, JUNO } from './chat'

interface Props {
  message: CopilotMessage
  uuid: UUID
  /** She is thinking: nothing else can be asked of her. */
  busy: boolean
}

/** JunoBubble is a line of the chat: what the person asked at the right, and what she says at the left. */
export function JunoBubble({ message, uuid, busy }: Props) {
  const styles = useStyles()
  const maxWidth = columnWidth(useWindowDimensions().width)
  if (message.role === 'user') {
    return (
      <View style={[styles.line, styles.mine]}>
        <Bubble tail tone="out" style={{ maxWidth }}>
          <Text
            size="base"
            selectable
            accessibilityLabel={`${t('globals.terms.you')}: ${message.content}`}
          >
            {message.content}
          </Text>
        </Bubble>
      </View>
    )
  }
  if (message.approval) {
    return (
      <View style={styles.line}>
        <Permission approval={message.approval} uuid={uuid} busy={busy} width={maxWidth} />
      </View>
    )
  }
  return (
    <View style={styles.line}>
      <Bubble tail tone="in" style={{ maxWidth }}>
        <Name />
        <RichText html={message.content} size="base" selectable />
      </Bubble>
      <AnswerActions html={message.content} uuid={uuid} />
    </View>
  )
}

/** Name says who speaks, as in any bubble of the AI. */
const Name = () => (
  <Text weight="semibold" color={personColor(JUNO)}>
    {JUNO}
  </Text>
)

/** AnswerActions takes an answer out of the private chat: to anywhere, to the reply or to a note. */
function AnswerActions({ html, uuid }: { html: string; uuid: UUID }) {
  const styles = useStyles()
  const canReply = useCan('messages:write')
  const canNote = useCan('messages:write_private')
  const [busy, setBusy] = useState(false)

  const insert = () => {
    const conversation = knownConversation(uuid)
    if (!conversation) return
    insertIntoReply(conversation, html)
    router.dismissTo(routes.conversation(uuid))
  }
  const note = async () => {
    setBusy(true)
    try {
      await addAsNote(uuid, html)
      toast.success(t('copilot.noteAdded'))
    } catch (error) {
      tellFailure(error, conversationKeys.messages(uuid))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.actions}>
      <Action
        icon="content-copy-outline-rounded"
        label={t('globals.terms.copy')}
        onPress={() => void copyText(htmlToText(html), t('globals.messages.copied'))}
      />
      {canReply ? (
        <Action
          icon="reply-outline-rounded"
          label={t('copilot.insertIntoReply')}
          onPress={insert}
        />
      ) : null}
      {canNote ? (
        <Action
          icon="sticky-note-2-outline-rounded"
          label={t('copilot.addAsPrivateNote')}
          loading={busy}
          onPress={() => void note()}
        />
      ) : null}
    </View>
  )
}

/** Action is a small circle under a bubble, in its colour. */
function Action({
  icon,
  label,
  loading,
  onPress
}: {
  icon: IconName
  label: string
  loading?: boolean
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      hitSlop={{ top: 4, bottom: 6, left: 5, right: 5 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(loading), busy: Boolean(loading) }}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      {loading ? (
        <Spinner color="mutedForeground" />
      ) : (
        <Icon name={icon} size={18} color="mutedForeground" />
      )}
    </Pressable>
  )
}

/** Permission is where she stops to ask whether she may use something outside the conversation. */
function Permission({
  approval,
  uuid,
  busy,
  width
}: {
  approval: ToolApproval
  uuid: UUID
  busy: boolean
  width: number
}) {
  const styles = useStyles()
  const answer = (approved: boolean) => void decide(uuid, approval, approved)
  return (
    <Bubble tail tone="in" style={{ width }}>
      <Name />
      <View style={styles.request}>
        <Text size="base" weight="semibold">
          {t('ai.toolApprovalTitle')}
        </Text>
        <ToolRequest approval={approval} />
      </View>
      <View style={styles.choices}>
        <BubbleButton
          strong
          label={t('globals.messages.approveAndRun')}
          disabled={busy}
          onPress={() => answer(true)}
        />
        <BubbleButton
          last
          label={t('globals.messages.reject')}
          disabled={busy}
          onPress={() => answer(false)}
        />
      </View>
    </Bubble>
  )
}

/** Thinking is in the place of the answer until it comes. */
export function Thinking() {
  const text = t('copilot.thinking')
  useAnnounce(text)
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={text}>
      <TypingBubble />
    </View>
  )
}

const ACTION = 34

const useStyles = createStyles((colors) => ({
  line: { alignItems: 'flex-start', marginTop: GAPS.other },
  mine: { alignItems: 'flex-end' },
  actions: { flexDirection: 'row', gap: space(2.5), marginTop: space(2) },
  action: {
    width: ACTION,
    height: ACTION,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: ACTION / 2,
    backgroundColor: colors.chatBubbleIn,
    boxShadow: shadows.bubble
  },
  pressed: { opacity: 0.6 },
  request: { gap: space(2), paddingVertical: space(1) },
  // From side to side, down to the end of the bubble.
  choices: {
    marginTop: space(2),
    marginHorizontal: -bubble.paddingHorizontal,
    marginBottom: -bubble.paddingVertical
  }
}))
