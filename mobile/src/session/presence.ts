import { api } from '@/api/client'
import type { Availability, CurrentAgent } from '@/api/types/account'
import { events } from '@/realtime/events'
import { useSession } from './store'

/** setAvailability changes the presence. The server keeps an absence the person chose, so its answer counts. */
export async function setAvailability(status: Availability, source: 'user' | 'idle' = 'user') {
  const { availability_status: saved } = await api.put<CurrentAgent>(
    '/api/v1/agents/me/availability',
    { status, source }
  )
  apply(saved)
  return saved
}

const apply = (status: Availability) =>
  useSession.setState(({ agent }) => ({
    agent: agent && { ...agent, availability_status: status }
  }))

/** comeBack says the person is here again, unless they chose to be away. */
export function comeBack() {
  const status = useSession.getState().agent?.availability_status
  if (status === 'away' || status === 'offline') {
    void setAvailability('online', 'idle').catch(() => undefined)
  }
}

/** watchPresence follows a change made in the web, or by the server, to the person's own presence. */
export function watchPresence() {
  const onChange = ({
    agent_id: id,
    availability_status: status
  }: {
    agent_id: number
    availability_status: string
  }) => {
    if (id === useSession.getState().agent?.id) apply(status as Availability)
  }
  events.on('agent_availability_update', onChange)
  return () => events.off('agent_availability_update', onChange)
}
