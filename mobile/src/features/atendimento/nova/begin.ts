import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { confirm } from '@/ui/menus'
import {
  addressOf,
  chooseEmailContact,
  chooseWhatsAppContact,
  discardDraft,
  isStarted,
  loadDraft,
  useNewConversation,
  type Contact,
  type NewChannel
} from './draft'

/**
 * begin opens the draft that was kept or, from a contact's page, a message to them. What was being written to
 * somebody else never changes hands: the person chooses between it and beginning again. It tells whether a draft
 * was opened.
 */
export async function begin(contact: Contact | null, channels: NewChannel[]): Promise<boolean> {
  await loadDraft()
  const state = useNewConversation.getState()
  const started = channels.find((channel) => isStarted[channel](state))
  if (!contact) {
    useNewConversation.setState({ channel: started ?? channels[0] })
    return started !== undefined
  }

  const other = channels.find(
    (channel) => isStarted[channel](state) && isForOther(channel, contact)
  )
  if (other) {
    const again = await confirm({
      title: t('app.newConversation.otherDraftTitle'),
      description: t('app.newConversation.otherDraft', { name: recipientOf(other) }),
      action: t('app.newConversation.discardOther'),
      cancel: t('app.newConversation.openDraft')
    })
    if (!again) {
      useNewConversation.setState({ channel: other })
      return true
    }
    discardDraft()
  }
  const fits: NewChannel[] = []
  if (contact.email) {
    chooseEmailContact(contact)
    fits.push('email')
  }
  if (contact.phone_number) {
    chooseWhatsAppContact(contact)
    fits.push('whatsapp')
  }
  useNewConversation.setState({
    channel: channels.find((channel) => fits.includes(channel)) ?? channels[0]
  })
  return started !== undefined && !other
}

function isForOther(channel: NewChannel, contact: Contact) {
  const state = useNewConversation.getState()
  const { contact: chosen } = state[channel]
  const address = addressOf[channel](state)
  // A draft without a recipient takes any.
  if (!chosen && !address) return false
  return channel === 'email' && !chosen ? address !== contact.email : chosen?.id !== contact.id
}

function recipientOf(channel: NewChannel) {
  const state = useNewConversation.getState()
  return fullName(state[channel].contact) || addressOf[channel](state)
}
