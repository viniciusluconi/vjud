import type { ComponentProps } from 'react'

import type { ThreadQuote } from '@/shared/atendimento'
import { QuotedMessage } from '../conversa/QuotedMessage'
import { forTouch } from './thread'

const NOBODY = { contact: { first_name: '', last_name: '' } }

/** Quote is the conversation's quote, with the AI in the place of the client. */
export const Quote = ({
  quote,
  ...props
}: Omit<ComponentProps<typeof QuotedMessage>, 'quote' | 'conversation'> & {
  quote: ThreadQuote
}) => (
  <QuotedMessage
    {...props}
    quote={{
      ...quote,
      text: forTouch(quote.text),
      from: quote.from === 'ai' ? 'contact' : 'agent',
      user_id: quote.user_id ?? undefined
    }}
    conversation={NOBODY}
  />
)
