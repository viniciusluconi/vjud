import { queryOptions } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { View } from 'react-native'

import { api } from '@/api/client'
import { agentsQuery, teamsQuery } from '@/api/people'
import type { SLAPolicy, Status } from '@/api/types/atendimento'
import { RowInput } from '@/features/contatos/FieldRow'
import { t, type TextKey } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { DayRow } from '@/ui/DateField'
import { PriorityIcon } from '@/ui/rows'
import { ChoiceRow, OfficeChoice, TagsChoice } from '../ChoiceRow'
import { channelLabel, priorityLabel, teamLabel } from '../labels'
import { inboxesQuery, prioritiesQuery } from '../queries'
import {
  kindOf,
  readDays,
  readTags,
  takesValue,
  writeDays,
  writeTags,
  type Condition
} from './filters'

const slaQuery = queryOptions({
  queryKey: ['politicas-de-sla'],
  queryFn: ({ signal }) => api.get<SLAPolicy[]>('/api/v1/sla', { signal })
})

const statusesQuery = queryOptions({
  queryKey: ['status'],
  queryFn: ({ signal }) => api.get<Status[]>('/api/v1/statuses', { signal })
})

const STATUSES: Record<string, TextKey> = {
  Open: 'globals.terms.open',
  Snoozed: 'globals.terms.snoozed',
  Resolved: 'globals.terms.resolved',
  Closed: 'globals.terms.closed'
}

interface FieldProps {
  value: string
  onChange: (value: string) => void
  invalid: boolean
}

/** valueRows are the lines that ask for what a condition compares with, in the way that suits its field. */
export function valueRows(
  { field, operator, value }: Condition,
  invalid: boolean,
  onChange: (value: string) => void
): ReactElement[] {
  if (!takesValue(operator)) return []
  const props: FieldProps = { value, onChange, invalid }
  switch (kindOf(field)) {
    case 'choice':
      return [<Choice key="value" field={field} {...props} />]
    case 'tags':
      return [
        <TagsChoice
          key="value"
          placeholder={t('placeholders.selectTags')}
          value={readTags(value)}
          onChange={(tags) => onChange(writeTags(tags))}
          invalid={invalid}
        />
      ]
    case 'date': {
      if (operator !== 'between')
        return [<DayRow key="value" label={t('globals.terms.pickDate')} {...props} />]
      const [from, until] = readDays(value)
      return [
        <DayRow
          key="from"
          label={t('globals.terms.from')}
          value={from}
          invalid={invalid && !from}
          onChange={(day) => onChange(writeDays(day, until))}
        />,
        <DayRow
          key="until"
          label={t('app.filter.until')}
          value={until}
          invalid={invalid && !until}
          onChange={(day) => onChange(writeDays(from, day))}
        />
      ]
    }
    case 'text':
    case 'exactText':
      return [<TextRow key="value" {...props} />]
    default:
      return []
  }
}

function TextRow({ value, onChange, invalid }: FieldProps) {
  const styles = useStyles()
  return (
    <View style={styles.text}>
      <RowInput
        value={value}
        onChangeText={onChange}
        accessibilityLabel={t('globals.terms.value')}
        placeholder={t('globals.terms.value')}
        autoCapitalize="none"
        autoCorrect={false}
        trailing={invalid ? <Icon name="error-rounded" size={18} color="destructive" /> : null}
        style={styles.input}
      />
    </View>
  )
}

function Choice({ field, ...rest }: { field: string } & FieldProps) {
  const title = t('placeholders.selectValue')
  const props = { title, placeholder: title, ...rest }
  switch (field) {
    case 'priority_id':
      return (
        <OfficeChoice
          query={prioritiesQuery}
          option={({ id, name }) => ({
            value: String(id),
            label: priorityLabel(name),
            leading: <PriorityIcon name={name} />
          })}
          {...props}
        />
      )
    case 'assigned_team_id':
      return (
        <OfficeChoice
          query={teamsQuery}
          option={(team) => ({ value: String(team.id), label: teamLabel(team) })}
          {...props}
        />
      )
    case 'assigned_user_id':
      return (
        <OfficeChoice
          query={agentsQuery}
          option={(agent) => ({ value: String(agent.id), label: fullName(agent) })}
          {...props}
        />
      )
    case 'inbox_id':
      return (
        <OfficeChoice
          query={inboxesQuery}
          option={({ id, name }) => ({ value: String(id), label: name })}
          {...props}
        />
      )
    case 'sla_policy_id':
      return (
        <OfficeChoice
          query={slaQuery}
          option={({ id, name }) => ({ value: String(id), label: name })}
          {...props}
        />
      )
    case 'status_id':
      return (
        <OfficeChoice
          query={statusesQuery}
          option={({ id, name }) => {
            const key = STATUSES[name]
            return { value: String(id), label: key ? t(key) : name }
          }}
          {...props}
        />
      )
    case 'last_interaction_sender':
      return (
        <ChoiceRow
          options={[
            { value: 'contact', label: t('globals.terms.contact') },
            { value: 'agent', label: t('globals.terms.agent') }
          ]}
          {...props}
        />
      )
    case 'channel':
      return (
        <ChoiceRow
          options={(['email', 'livechat', 'whatsapp'] as const).map((channel) => ({
            value: channel,
            label: channelLabel(channel)
          }))}
          {...props}
        />
      )
    default:
      return null
  }
}

const useStyles = createStyles(() => ({
  text: { minHeight: 52, justifyContent: 'center', paddingHorizontal: space(4) },
  input: { marginTop: 0 }
}))
