import { api } from '@/api/client'
import { agentsQuery, teamsQuery } from '@/api/people'
import { queryClient } from '@/api/queries'
import type { AgentCompact } from '@/api/types/atendimento'
import { shareFile } from '@/features/arquivos/files'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { useSession } from '@/session/store'
import { Avatar, presenceLabel } from '@/ui/Avatar'
import { pickMany, pickOne, type Option } from '@/ui/menus'
import { PriorityIcon } from '@/ui/rows'
import { toast } from '@/ui/toast'
import {
  conversationQuery,
  patchConversation,
  settingsQuery,
  prioritiesQuery,
  tagsQuery
} from './queries'
import { agentLabel, priorityLabel, teamLabel } from './labels'
import { TagIcon } from './TagIcon'

// What can be done to a conversation from more than one screen: the list's menu, the selection of several and the
// conversation's details. Each function asks the server once and then shows the result wherever the conversation
// is. They reject with the error; who calls shows it.

const path = (uuid: string) => `/api/v1/conversations/${uuid}`

const assigneeOf = (agent: AgentCompact) => ({
  id: agent.id,
  type: agent.type,
  first_name: agent.first_name,
  last_name: agent.last_name,
  avatar_url: agent.avatar_url,
  availability_status: agent.availability_status
})

/** assignAgent gives the conversation to an agent, or to nobody with null. */
export async function assignAgent(uuid: string, agentId: number | null) {
  if (agentId === null) await api.put(`${path(uuid)}/assignee/user/remove`)
  else await api.put(`${path(uuid)}/assignee/user`, { assignee_id: agentId })
  const agent = queryClient.getQueryData(agentsQuery.queryKey)?.find((item) => item.id === agentId)
  patchConversation(uuid, {
    assigned_user_id: agentId,
    assignee: agent ? assigneeOf(agent) : null
  })
}

/** assignTeam gives the conversation to a team, or to none with null. */
export async function assignTeam(uuid: string, teamId: number | null) {
  if (teamId === null) await api.put(`${path(uuid)}/assignee/team/remove`)
  else await api.put(`${path(uuid)}/assignee/team`, { assignee_id: teamId })
  const before = queryClient.getQueryData(conversationQuery(uuid).queryKey)?.assigned_team_id
  patchConversation(uuid, {
    assigned_team_id: teamId,
    // As the server does: another team clears the agent, and no team keeps them.
    ...(teamId !== null && teamId !== before ? { assigned_user_id: null, assignee: null } : {})
  })
}

export async function setPriority(uuid: string, name: string) {
  await api.put(`${path(uuid)}/priority`, { priority: name })
  const priority = queryClient
    .getQueryData(prioritiesQuery.queryKey)
    ?.find((item) => item.name === name)
  patchConversation(uuid, { priority: name, ...(priority ? { priority_id: priority.id } : {}) })
}

/** setTags changes the tags by name, showing the result at once and going back when it is refused. */
export async function setTags(
  uuid: string,
  tags: string[],
  {
    action = 'set_tags',
    before
  }: { action?: 'set_tags' | 'add_tags' | 'remove_tags'; before: string[] }
) {
  const after =
    action === 'set_tags'
      ? tags
      : action === 'add_tags'
        ? [...new Set([...before, ...tags])]
        : before.filter((tag) => !tags.includes(tag))
  patchConversation(uuid, { tags: after })
  try {
    await api.post(`${path(uuid)}/tags`, { action, tags })
  } catch (error) {
    patchConversation(uuid, { tags: before })
    throw error
  }
}

// ---------------------------------------------------------------- choosing

const none = (label: string): Option<null> => ({ value: null, label })

/** chooseAgent lists the agents. Null means nobody, and undefined that the person closed the list. */
export async function chooseAgent(
  current: number | null | undefined,
  { nobody = t('globals.terms.none') }: { nobody?: string | null } = {}
): Promise<number | null | undefined> {
  const [agents, settings] = await Promise.all([
    queryClient.fetchQuery(agentsQuery),
    queryClient.fetchQuery(settingsQuery).catch(() => undefined)
  ])
  const me = useSession.getState().agent?.id
  const options: Option<number | null>[] = agents
    .filter((agent) => agent.enabled || agent.id === current)
    // Who is choosing comes first, as in the web.
    .sort((a, b) => Number(b.id === me) - Number(a.id === me))
    .map((agent) => {
      const presence = agent.type === 'ai_assistant' ? undefined : agent.availability_status
      return {
        value: agent.id,
        label: agentLabel(agent, me),
        hint: presence && presenceLabel(presence),
        leading: (
          <Avatar
            name={fullName(agent)}
            uri={agent.avatar_url}
            size={28}
            assistant={agent.type === 'ai_assistant'}
            presence={presence}
          />
        ),
        disabled:
          agent.availability_status === 'away_and_reassigning' &&
          settings?.['app.block_assign_away_reassigning'] === true
      }
    })
  return pickOne<number | null>({
    title: t('placeholders.selectAgent'),
    options: nobody === null ? options : [none(nobody), ...options],
    // Undefined is several conversations at once: none of them is said to be with anybody.
    selected: current,
    search: true
  })
}

/** chooseTeam lists the teams. Null means none, and undefined that the person closed the list. */
export async function chooseTeam(
  current: number | null | undefined,
  { nobody = t('globals.terms.none') }: { nobody?: string | null } = {}
): Promise<number | null | undefined> {
  const teams = await queryClient.fetchQuery(teamsQuery)
  const options: Option<number | null>[] = teams.map((team) => ({
    value: team.id,
    label: teamLabel(team)
  }))
  return pickOne<number | null>({
    title: t('placeholders.selectTeam'),
    options: nobody === null ? options : [none(nobody), ...options],
    selected: current
  })
}

/** chooseTags lists the tags, by name. Undefined when the person closes the list without saving. */
export async function chooseTags(current: string[]): Promise<string[] | undefined> {
  const tags = await queryClient.fetchQuery(tagsQuery)
  // A tag that was deleted still names conversations.
  const names = [...new Set([...tags.map((tag) => tag.name), ...current])]
  return pickMany({
    title: t('placeholders.selectTags'),
    options: names.map((name) => ({
      value: name,
      label: name,
      leading: <TagIcon look={tags.find((tag) => tag.name === name)} />
    })),
    selected: current,
    empty: names.length ? undefined : t('conversation.noLabels')
  })
}

/** choosePriority lists the priorities. Undefined when the person closes the list. */
export async function choosePriority(current: string | null | undefined) {
  const priorities = await queryClient.fetchQuery(prioritiesQuery)
  return pickOne({
    title: t('placeholders.selectPriority'),
    options: priorities.map(({ name }) => ({
      value: name,
      label: priorityLabel(name),
      leading: <PriorityIcon name={name} />
    })),
    selected: current ?? undefined
  })
}

/** shareTranscript gives the public messages as a text, in the share sheet. */
export async function shareTranscript(uuid: string, reference: string) {
  try {
    await shareFile({
      name: t('app.thread.transcriptFile', { reference }),
      path: `/api/v1/conversations/${uuid}/transcript`
    })
  } catch (error) {
    toast.error(error)
  }
}
