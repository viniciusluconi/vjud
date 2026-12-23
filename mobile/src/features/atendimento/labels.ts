import type { AgentCompact, Channel, TeamCompact } from '@/api/types/atendimento'
import { t, tAny } from '@/i18n'
import { fullName } from '@/lib/text'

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

/** agentLabel names someone of the office, and says when it is the person themselves. */
export const agentLabel = (
  agent: Pick<AgentCompact, 'id' | 'first_name' | 'last_name'>,
  me: number | undefined
) => `${fullName(agent)}${agent.id === me ? ` (${t('globals.terms.you')})` : ''}`

/** teamLabel is a team's name after its emoji. */
export const teamLabel = ({ emoji, name }: Pick<TeamCompact, 'emoji' | 'name'>) =>
  [emoji, name].filter(Boolean).join(' ')

/**
 * chosenLabel names who was chosen in one of the office's lists, or gives nothing when it is nobody. A name that has
 * not come yet is not the same as nobody.
 */
export function chosenLabel(
  id: number | null,
  name: string | undefined,
  { data, isError }: { data: unknown; isError: boolean }
) {
  if (!id) return undefined
  if (name || data) return name
  return t(isError ? 'app.state.errorTitle' : 'globals.terms.loading')
}
