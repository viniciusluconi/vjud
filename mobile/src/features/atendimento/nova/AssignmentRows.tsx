import { useQuery } from '@tanstack/react-query'

import { agentsQuery, teamsQuery } from '@/api/people'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { Avatar } from '@/ui/Avatar'
import { toast } from '@/ui/toast'
import { chooseAgent, chooseTeam } from '../actions'
import { agentLabel, chosenLabel, teamLabel } from '../labels'
import { settingsQuery } from '../queries'
import { FormRow, RowSelect } from './rows'

/**
 * useAssignee gives who the conversation starts with. The person themselves is the first choice, but not while
 * they are away and the office does not assign to who is away.
 */
export function useAssignee(chosen: number | null) {
  const me = useAgent()
  const { data: settings } = useQuery(settingsQuery)
  const refused =
    chosen !== null &&
    chosen === me?.id &&
    me.availability_status === 'away_and_reassigning' &&
    settings?.['app.block_assign_away_reassigning'] === true
  return refused ? null : chosen
}

interface Props {
  team: number | null
  agent: number | null
  onChange: (change: { team: number | null } | { agent: number | null }) => void
}

/** AssignmentRows choose the team and the agent who take care of the new conversation. */
export function AssignmentRows({ team, agent, onChange }: Props) {
  const me = useAgent()
  const teams = useQuery(teamsQuery)
  const agents = useQuery(agentsQuery)
  const chosenTeam = teams.data?.find((item) => item.id === team)
  const chosenAgent = agents.data?.find((item) => item.id === agent)
  return (
    <>
      <FormRow label={t('globals.terms.team')} open>
        <RowSelect
          label={t('globals.terms.team')}
          placeholder={t('placeholders.selectTeam')}
          value={chosenLabel(team, chosenTeam && teamLabel(chosenTeam), teams)}
          onPress={() =>
            chooseTeam(team).then((id) => id !== undefined && onChange({ team: id }), toast.error)
          }
        />
      </FormRow>
      <FormRow label={t('globals.terms.agent')}>
        <RowSelect
          label={t('globals.terms.agent')}
          placeholder={t('placeholders.selectAgent')}
          value={chosenLabel(agent, chosenAgent && agentLabel(chosenAgent, me?.id), agents)}
          leading={
            chosenAgent ? (
              <Avatar
                name={fullName(chosenAgent)}
                uri={chosenAgent.avatar_url}
                size={28}
                assistant={chosenAgent.type === 'ai_assistant'}
              />
            ) : null
          }
          onPress={() =>
            chooseAgent(agent).then(
              (id) => id !== undefined && onChange({ agent: id }),
              toast.error
            )
          }
        />
      </FormRow>
    </>
  )
}
