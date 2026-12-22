import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { agentsQuery, teamsQuery } from '@/api/people'
import type { Conversation } from '@/api/types/atendimento'
import { tellFailure } from '@/features/contatos/failure'
import { t } from '@/i18n'
import { Icon, type IconName } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { useAgent, useCan } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Row } from '@/ui/rows'
import { Spinner } from '@/ui/Spinner'
import {
  assignAgent,
  assignTeam,
  chooseAgent,
  choosePriority,
  chooseTeam,
  setPriority
} from '../actions'
import { priorityLabel } from '../labels'
import { conversationKeys } from '../queries'
import { Tags } from './Tags'

/** Assignment is who takes care of the conversation, how urgent it is and its tags. */
export function Assignment({ conversation }: { conversation: Conversation }) {
  const styles = useStyles()
  const me = useAgent()?.id
  const canAssignAgent = useCan('conversations:update_user_assignee')
  const canAssignTeam = useCan('conversations:update_team_assignee')
  const canPrioritize = useCan('conversations:update_priority')
  const { data: agents } = useQuery(agentsQuery)
  const { data: teams } = useQuery(teamsQuery)
  const { uuid, assigned_user_id: agentId, assigned_team_id: teamId, priority } = conversation

  const agent = conversation.assignee ?? agents?.find(({ id }) => id === agentId)
  const team = teams?.find(({ id }) => id === teamId)
  const none = t('globals.terms.none')
  return (
    <View style={styles.rows}>
      <Setting
        uuid={uuid}
        icon="person-outline-rounded"
        title={t('globals.terms.agent')}
        value={
          agentId && agent
            ? `${fullName(agent)}${agentId === me ? ` (${t('globals.terms.you')})` : ''}`
            : none
        }
        current={agentId}
        choose={canAssignAgent ? () => chooseAgent(agentId) : undefined}
        save={(id) => assignAgent(uuid, id)}
      />
      <Setting
        uuid={uuid}
        icon="group-outline-rounded"
        title={t('globals.terms.team')}
        value={teamId && team ? [team.emoji, team.name].filter(Boolean).join(' ') : none}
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
      <Tags conversation={conversation} />
    </View>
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

/** Setting is a row with what is chosen under its name. It turns while the server saves another choice. */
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
    <Row
      icon={icon}
      title={title}
      value={value}
      onPress={choose && !busy ? () => void change() : undefined}
      trailing={
        busy ? (
          <Spinner size={16} />
        ) : choose ? (
          <Icon name="expand-more-rounded" size={16} color="mutedForeground" />
        ) : undefined
      }
    />
  )
}

const useStyles = createStyles(() => ({
  rows: { gap: space(0.5), paddingVertical: space(2) }
}))
