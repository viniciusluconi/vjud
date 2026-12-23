import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { agentsQuery, teamsQuery } from '@/api/people'
import type { Conversation } from '@/api/types/atendimento'
import { tellFailure } from '@/api/failure'
import { DataRow } from '@/features/contatos/DataRow'
import { t } from '@/i18n'
import type { IconName } from '@/icons/Icon'
import { useAgent, useCan } from '@/session/store'
import { Group } from '@/ui/rows'
import {
  assignAgent,
  assignTeam,
  chooseAgent,
  choosePriority,
  chooseTeam,
  setPriority
} from '../actions'
import { agentLabel, chosenLabel, priorityLabel, teamLabel } from '../labels'
import { conversationKeys } from '../queries'
import { Tags } from './Tags'

/** Assignment is who takes care of the conversation, how urgent it is and its tags. */
export function Assignment({ conversation }: { conversation: Conversation }) {
  const me = useAgent()?.id
  const canAssignAgent = useCan('conversations:update_user_assignee')
  const canAssignTeam = useCan('conversations:update_team_assignee')
  const canPrioritize = useCan('conversations:update_priority')
  const canTag = useCan('conversations:update_tags')
  const agents = useQuery(agentsQuery)
  const teams = useQuery(teamsQuery)
  const { uuid, assigned_user_id: agentId, assigned_team_id: teamId, priority, tags } = conversation

  const agent = conversation.assignee ?? agents.data?.find(({ id }) => id === agentId)
  const team = teams.data?.find(({ id }) => id === teamId)
  const none = t('globals.terms.none')
  return (
    <Group icons>
      <Setting
        uuid={uuid}
        icon="person-outline-rounded"
        title={t('globals.terms.agent')}
        value={chosenLabel(agentId, agent && agentLabel(agent, me), agents) ?? none}
        current={agentId}
        choose={canAssignAgent ? () => chooseAgent(agentId) : undefined}
        save={(id) => assignAgent(uuid, id)}
      />
      <Setting
        uuid={uuid}
        icon="group-outline-rounded"
        title={t('globals.terms.team')}
        value={chosenLabel(teamId, team && teamLabel(team), teams) ?? none}
        current={teamId}
        choose={canAssignTeam ? () => chooseTeam(teamId) : undefined}
        save={(id) => assignTeam(uuid, id)}
      />
      <Setting
        uuid={uuid}
        icon="flag-outline-rounded"
        title={t('globals.terms.priority')}
        value={priorityLabel(priority)}
        current={priority}
        choose={canPrioritize ? () => choosePriority(priority) : undefined}
        save={(name) => setPriority(uuid, name)}
      />
      {canTag || tags?.length ? <Tags uuid={uuid} tags={tags ?? []} canChange={canTag} /> : null}
    </Group>
  )
}

interface SettingProps<T> {
  uuid: string
  icon: IconName
  title: string
  value: string
  current: T | null
  /** Opens the list to choose from. Left out for who may only see. */
  choose?: () => Promise<T | undefined>
  save: (value: T) => Promise<void>
}

/** Setting is a row with what is chosen. It turns while the server saves another choice. */
function Setting<T>({ uuid, icon, title, value, current, choose, save }: SettingProps<T>) {
  const [busy, setBusy] = useState(false)
  const change = async () => {
    try {
      const chosen = await choose?.()
      if (chosen === undefined || chosen === current) return
      setBusy(true)
      await save(chosen)
    } catch (error) {
      tellFailure(error, conversationKeys.detail(uuid))
    } finally {
      setBusy(false)
    }
  }
  return (
    <DataRow
      icon={icon}
      label={title}
      busy={busy}
      mark={choose && 'unfold-more-rounded'}
      onPress={choose && (() => void change())}
      accessibilityLabel={`${title}, ${value}`}
    >
      {value}
    </DataRow>
  )
}
