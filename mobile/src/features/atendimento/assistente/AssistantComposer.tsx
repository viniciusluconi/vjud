import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import type { AIThreadMessage, UUID } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { haptics } from '@/lib/haptics'
import { createStyles, space } from '@/theme'
import { shadows } from '@/theme/effects'
import { IconButton } from '@/ui/Button'
import { toast } from '@/ui/toast'
import { MessageField, type FieldHandle } from '../compositor/MessageField'
import { Quote } from './Quote'
import { quoteOf } from './thread'
import { sendToThread } from './threads'

// The server cuts what goes beyond this without saying so.
const MAX_TEXT = 4000

interface Props {
  assistant: number
  name: string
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
  replyTo,
  onCancelReply,
  onShow,
  onSent
}: Props) {
  const styles = useStyles()
  const field = useRef<FieldHandle>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const blank = !text.trim()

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
    <View style={styles.bar}>
      <View style={[styles.pill, replyTo && styles.pillWithQuote]}>
        {replyTo ? (
          <View style={styles.quote}>
            <Quote
              compact
              quote={quoteOf(replyTo, name)}
              onPress={() => onShow(replyTo.uuid)}
              style={styles.quoted}
            />
            <IconButton
              icon="close-rounded"
              label={t('conversation.reply.cancel')}
              color="mutedForeground"
              onPress={onCancelReply}
            />
          </View>
        ) : null}
        <View style={styles.row}>
          <View style={styles.field}>
            <MessageField
              ref={field}
              value={text}
              // Not turned off while it sends: that would take the keyboard away.
              onChangeText={(value) => {
                if (!sending) setText(value.slice(0, MAX_TEXT))
              }}
              onSelect={ignore}
              placeholder={t(
                replyTo ? 'aiThread.composer.replyPlaceholder' : 'aiThread.composer.placeholder'
              )}
              style={styles.text}
            />
          </View>
          <IconButton
            icon="send-rounded"
            label={t('globals.messages.send')}
            variant={blank ? 'ghost' : 'default'}
            color={blank ? 'mutedForeground' : undefined}
            disabled={blank}
            loading={sending}
            onPress={() => void send()}
            style={styles.send}
          />
        </View>
      </View>
    </View>
  )
}

const ignore = () => undefined

const useStyles = createStyles((colors) => ({
  bar: { paddingHorizontal: space(2), paddingTop: space(1), paddingBottom: space(2) },
  pill: {
    minHeight: 52,
    padding: space(1.5),
    borderRadius: 26,
    borderCurve: 'continuous',
    backgroundColor: colors.card,
    boxShadow: shadows.composer
  },
  pillWithQuote: { borderRadius: 20 },
  quote: { flexDirection: 'row', alignItems: 'center', gap: space(1), paddingBottom: space(1) },
  quoted: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  field: {
    flex: 1,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: space(3),
    paddingVertical: space(2)
  },
  text: { fontSize: 16, lineHeight: 24, maxHeight: 160 },
  // Without something to send it rests plain, not faded.
  send: { opacity: 1 }
}))
