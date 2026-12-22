import type { Channel } from '@/api/types/atendimento'
import { t, tAny } from '@/i18n'

const PRIORITIES: Record<string, string> = {
  low: 'globals.terms.low',
  medium: 'globals.terms.medium',
  high: 'globals.terms.high'
}

/** priorityLabel translates a priority. The server only knows the English name, which is what goes back. */
export const priorityLabel = (name: string | null | undefined) =>
  name
    ? tAny(PRIORITIES[name.toLowerCase()] ?? '', undefined, undefined, name)
    : t('globals.terms.none')

const CHANNELS: Record<Channel, string> = {
  email: 'globals.terms.email',
  whatsapp: 'globals.terms.whatsapp',
  livechat: 'globals.terms.liveChat'
}

export const channelLabel = (channel: Channel) =>
  tAny(CHANNELS[channel], undefined, undefined, channel)
