import { queryOptions, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { events } from '@/realtime/events'
import { api } from './client'
import { queryClient } from './queries'
import type { AgentCompact, TeamCompact } from './types/atendimento'

// Who works in the office: names and photos of agents, and the teams. Everyone signed in may read them.

const KEPT = 5 * 60_000

export const agentsQuery = queryOptions({
  queryKey: ['agentes'],
  queryFn: ({ signal }) => api.get<AgentCompact[]>('/api/v1/agents/compact', { signal }),
  staleTime: KEPT
})

export const teamsQuery = queryOptions({
  queryKey: ['equipes'],
  queryFn: ({ signal }) => api.get<TeamCompact[]>('/api/v1/teams/compact', { signal }),
  staleTime: KEPT
})

/** useAgentById finds an agent by id, for their photo beside a name the server already sent. */
export function useAgentById() {
  const { data } = useQuery(agentsQuery)
  return useMemo(() => {
    const byId = new Map(data?.map((agent) => [agent.id, agent]))
    return (id: number | null | undefined) => (id ? byId.get(id) : undefined)
  }, [data])
}

/** watchPeople keeps each agent's presence up to date while the person is signed in. */
export function watchPeople() {
  const onPresence = ({
    agent_id: id,
    availability_status: status
  }: {
    agent_id: number
    availability_status: string
  }) =>
    queryClient.setQueryData(agentsQuery.queryKey, (agents) =>
      agents?.map((agent) =>
        agent.id === id
          ? { ...agent, availability_status: status as AgentCompact['availability_status'] }
          : agent
      )
    )
  events.on('agent_availability_update', onPresence)
  return () => events.off('agent_availability_update', onPresence)
}
