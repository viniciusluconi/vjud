import type { Channel } from '@/api/types/atendimento'
import { Icon } from '@/icons/Icon'
import { WhatsAppIcon } from '@/icons/WhatsAppIcon'

/** ChannelIcon says where a conversation comes from. */
export function ChannelIcon({ channel }: { channel: Channel | null }) {
  if (channel === 'whatsapp') return <WhatsAppIcon size={14} color="mutedForeground" />
  return (
    <Icon
      name={channel === 'livechat' ? 'chat-bubble-outline-rounded' : 'mail-outline-rounded'}
      size={14}
      color="mutedForeground"
    />
  )
}
