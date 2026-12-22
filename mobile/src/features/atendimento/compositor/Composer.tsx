import type { Conversation, Message } from '@/api/types/atendimento'

interface Props {
  conversation: Conversation
  /** The message being answered, shown above the field. */
  quoted: Message | null
  onQuoteEnd: () => void
}

/** Composer writes and sends the answer, or a private note, at the bottom of a conversation. */
export function Composer(_props: Props) {
  // To be written.
  return null
}
