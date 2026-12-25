import type { ComponentProps } from 'react'

import type { JunoQuote as Quoted } from '@/api/types/juno'
import { t } from '@/i18n'
import { useAgent } from '@/session/store'
import { QuotedMessage } from '../atendimento/conversa/QuotedMessage'
import { isMine, quoteText } from './messages'

const NOBODY = { contact: { first_name: '', last_name: '' } }

/** JunoQuote is the conversation's quote, with Juno in the place of the client. */
export function JunoQuote({
  quote,
  ...props
}: Omit<ComponentProps<typeof QuotedMessage>, 'quote' | 'conversation'> & { quote: Quoted }) {
  const me = useAgent()?.id
  return (
    <QuotedMessage
      {...props}
      quote={{
        uuid: quote.uuid,
        from: isMine(quote) ? 'agent' : 'contact',
        author: t('juno.name'),
        user_id: me,
        text: quoteText(quote) || t('conversation.attach.document')
      }}
      conversation={NOBODY}
    />
  )
}
