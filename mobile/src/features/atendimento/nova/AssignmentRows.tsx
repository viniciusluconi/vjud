import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { agentsQuery, teamsQuery } from '@/api/people'
import { t } from '@/i18n'
import { fullName } from '@/lib/text'
import { useAgent } from '@/session/store'
import { createStyles, space } from '@/theme'
import { Avatar } from '@/ui/Avatar'
import { Group, Row } from '@/ui/rows'
import { Text } from '@/ui/Text'
import { toast } from '@/ui/toast'
import { chooseAgent, chooseTeam } from '../actions'
import { agentLabel, chosenLabel, teamLabel } from '../labels'
import { settingsQuery } from '../queries'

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
  const styles = useStyles()
  const me = useAgent()
  const teams = useQuery(teamsQuery)
  const agents = useQuery(agentsQuery)
  const chosenTeam = teams.data?.find((item) => item.id === team)
  const chosenAgent = agents.data?.find((item) => item.id === agent)
  return (
    <Group style={styles.block}>
      <AssigneeRow
        title={t('globals.terms.team')}
        chosen={chosenLabel(team, chosenTeam && teamLabel(chosenTeam), teams)}
        onPress={() =>
          chooseTeam(team).then((id) => id !== undefined && onChange({ team: id }), toast.error)
        }
      />
      <AssigneeRow
        title={t('globals.terms.agent')}
        chosen={chosenLabel(agent, chosenAgent && agentLabel(chosenAgent, me?.id), agents)}
        photo={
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
          chooseAgent(agent).then((id) => id !== undefined && onChange({ agent: id }), toast.error)
        }
      />
    </Group>
  )
}

/** AssigneeRow has at its end who was chosen. */
function AssigneeRow({
  title,
  chosen = t('globals.terms.select'),
  photo,
  onPress
}: {
  title: string
  chosen: string | undefined
  photo?: ReactNode
  onPress: () => void
}) {
  const styles = useStyles()
  return (
    <Row
      title={title}
      accessibilityLabel={`${title}, ${chosen}`}
      trailing={
        <View style={styles.chosen}>
          {photo}
          <Text size="base" color="mutedForeground" numberOfLines={1} style={styles.name}>
            {chosen}
          </Text>
        </View>
      }
      chevron
      onPress={onPress}
    />
  )
}

const useStyles = createStyles(() => ({
  block: { marginHorizontal: space(4) },
  // All that the name of the row leaves, and no more: the name does not break when this is long.
  chosen: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space(2),
    flexGrow: 1000,
    flexShrink: 1,
    flexBasis: 0
  },
  name: { flexShrink: 1 }
}))
