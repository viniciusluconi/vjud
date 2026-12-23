import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import type { AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { IconButton } from '@/ui/Button'
import { toast } from '@/ui/toast'
import { AskBar } from '../compositor/AskBar'
import type { FieldHandle } from '../compositor/MessageField'
import { Quote } from './Quote'
import { quoteOf } from './thread'
import { sendToThread } from './threads'

// The server cuts what goes beyond this without saying so.
const MAX_TEXT = 4000

interface Props {
  assistant: number
  name: string
  /** What was said before is known: only then it is sure what was sent, if the answer is lost. */
  ready: boolean
  /** The message being answered. */
  replyTo: AIThreadMessage | null
  onCancelReply: () => void
  onShow: (uuid: UUID) => void
  onSent: () => void
}

/** AssistantComposer writes to the AI: an answer to one of its messages, or a guidance. */
export function AssistantComposer({
  assistant,
  name,
  ready,
  replyTo,
  onCancelReply,
  onShow,
  onSent
}: Props) {
  const styles = useStyles()
  const field = useRef<FieldHandle>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

  const answering = replyTo?.uuid
  useEffect(() => {
    if (answering) field.current?.focus()
  }, [answering])

  const send = async () => {
    haptics.light()
    setSending(true)
    try {
      await sendToThread(assistant, text.trim(), replyTo?.uuid)
      setText('')
      onSent()
    } catch (error) {
      toast.error(error)
    } finally {
      setSending(false)
    }
  }

  return (
    <AskBar
      ref={field}
      text={text}
      // Not turned off while it sends: that would take the keyboard away.
      onChange={(value) => {
        if (!sending) setText(value.slice(0, MAX_TEXT))
      }}
      placeholder={t(
        replyTo ? 'aiThread.composer.replyPlaceholder' : 'aiThread.composer.placeholder'
      )}
      quote={
        replyTo ? (
          <View style={styles.quote}>
            <Quote
              compact
              quote={quoteOf(replyTo, name)}
              onPress={() => onShow(replyTo.uuid)}
              style={styles.quoted}
            />
            <IconButton
              icon="cancel-outline-rounded"
              label={t('conversation.reply.cancel')}
              color="mutedForeground"
              onPress={onCancelReply}
            />
          </View>
        ) : null
      }
      busy={!ready}
      sending={sending}
      onSend={() => void send()}
    />
  )
}

const useStyles = createStyles(() => ({
  // Its corners follow the field's, which is 6 around it.
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: space(1.5),
    paddingLeft: space(1.5)
  },
  quoted: { flex: 1, borderRadius: 14, borderCurve: 'continuous' }
}))
