import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import type { Conversation, Message, WhatsAppTemplate } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { present, type OverlayProps } from '@/ui/overlay'
import { Sheet } from '@/ui/Sheet'
import { toast } from '@/ui/toast'
import { mergeMessage, refreshThread } from '../conversa/messages'
import { TemplateSection } from '../nova/TemplateSection'
import { SendAction } from './Pieces'
import { SheetPage, useGrouped } from './SheetPage'
import { isTemplateReady, templatesQuery } from './whatsapp'

/** sendTemplate lets the person choose a template Meta approved, fill it in and send it. */
export const sendTemplate = (conversation: Conversation) =>
  present((overlay) => <TemplateSheet {...overlay} conversation={conversation} />)

function TemplateSheet({
  visible,
  close,
  onClosed,
  conversation: { uuid, inbox_id: inbox }
}: OverlayProps<void> & { conversation: Conversation }) {
  const query = useQuery(templatesQuery(inbox))
  const [template, setTemplate] = useState<WhatsAppTemplate>()
  const [values, setValues] = useState<Record<string, string>>({})
  const [sending, setSending] = useState(false)
  const complete = template && isTemplateReady(template, values)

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
      onRequestClose={() => close()}
      onClosed={onClosed}
      title={t('globals.messages.sendTemplate')}
      action={
        template ? (
          <SendAction disabled={!complete} loading={sending} onPress={() => void send()} />
        ) : null
      }
      tall
      locked={sending}
      style={useGrouped()}
    >
      <SheetPage>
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
      </SheetPage>
    </Sheet>
  )
}
