import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type { Conversation, Message, WhatsAppTemplate } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { createStyles, space } from '@/theme'
import { Button } from '@/ui/Button'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toast'
import { mergeMessage, refreshThread } from '../conversa/messages'
import { TemplateSection } from '../nova/TemplateSection'
import { templateFields, templatesQuery } from './whatsapp'

/** sendTemplate lets the person choose a template Meta approved, fill it in and send it. */
export const sendTemplate = (conversation: Conversation) =>
  present((overlay) => <TemplateSheet {...overlay} conversation={conversation} />)

function TemplateSheet({
  visible,
  close,
  onClosed,
  conversation: { uuid, inbox_id: inbox }
}: OverlayProps<void> & { conversation: Conversation }) {
  const styles = useStyles()
  const query = useQuery(templatesQuery(inbox))
  const [template, setTemplate] = useState<WhatsAppTemplate>()
  const [values, setValues] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const complete = template && templateFields(template).every(({ key }) => values[key]?.trim())

  const send = async () => {
    setSending(true)
    try {
      const message = await api.post<Message>(`/api/v1/conversations/${uuid}/messages`, {
        sender_type: 'agent',
        private: false,
        message: '',
        whatsapp_template_id: template?.id,
        whatsapp_template_params: values
      })
      mergeMessage(uuid, message)
      toast.success(t('conversation.whatsapp.templateSent'))
      close()
    } catch (error) {
      toast.error(error)
      if (isUncertain(error)) {
        // It may have gone: the thread is where to look, before it is sent again.
        void refreshThread(uuid)
        close()
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <Sheet
      visible={visible}
      onRequestClose={() => {
        if (!sending) close()
      }}
      onClosed={onClosed}
      title={t('globals.messages.sendTemplate')}
      tall
    >
      <ScrollView
        style={styles.list}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <TemplateSection
          query={query}
          template={template}
          values={values}
          onChoose={(chosen) => {
            setTemplate(chosen ?? undefined)
            setValues({})
          }}
          onValue={(key, value) => setValues((before) => ({ ...before, [key]: value }))}
        />
      </ScrollView>
      {template ? (
        <View style={styles.footer}>
          <Button
            block
            size="lg"
            label={t('globals.messages.send')}
            loading={sending}
            disabled={!complete}
            onPress={() => void send()}
          />
        </View>
      ) : null}
    </Sheet>
  )
}

const useStyles = createStyles(() => ({
  list: { flex: 1 },
  content: { paddingBottom: space(4) },
  footer: { paddingHorizontal: space(4), paddingTop: space(3) }
}))
