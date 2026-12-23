import { queryOptions } from '@tanstack/react-query'
import { View } from 'react-native'

import { api } from '@/api/client'
import { agentsQuery, teamsQuery } from '@/api/people'
import type { SLAPolicy, Status } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { fullName } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { DateField } from '@/ui/DateField'
import { Input } from '@/ui/Input'
import { Select } from '@/ui/menus'
import { PriorityIcon } from '@/ui/rows'
import { channelLabel, priorityLabel, teamLabel } from '../labels'
import { OfficeSelect, TagsSelect } from '../OfficeSelect'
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

/** ValueField asks for what a condition compares with, in the way that suits its field. */
export function ValueField({
  condition,
  invalid,
  onChange
}: { condition: Condition } & Omit<FieldProps, 'value'>) {
  const { field, operator, value } = condition
  if (!takesValue(operator)) return null
  const props: FieldProps = { value, onChange, invalid }
  switch (kindOf(field)) {
    case 'choice':
      return <Choice field={field} {...props} />
    case 'tags':
      return (
        <TagsSelect
          value={readTags(value)}
          onChange={(tags) => onChange(writeTags(tags))}
          invalid={invalid}
        />
      )
    case 'date':
      return operator === 'between' ? (
        <Days {...props} />
      ) : (
        <DateField
          title={t('globals.terms.pickDate')}
          placeholder={t('globals.terms.pickDate')}
          {...props}
        />
      )
    case 'text':
    case 'exactText':
      return (
        <Input
          value={value}
          onChangeText={onChange}
          invalid={invalid}
          accessibilityLabel={t('globals.terms.value')}
          placeholder={t('globals.terms.value')}
          autoCapitalize="none"
          autoCorrect={false}
        />
      )
    default:
      return null
  }
}

function Choice({ field, ...rest }: { field: string } & FieldProps) {
  const title = t('placeholders.selectValue')
  const props = { title, placeholder: title, ...rest }
  switch (field) {
    case 'priority_id':
      return (
        <OfficeSelect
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
        <OfficeSelect
          query={teamsQuery}
          option={(team) => ({ value: String(team.id), label: teamLabel(team) })}
          {...props}
        />
      )
    case 'assigned_user_id':
      return (
        <OfficeSelect
          query={agentsQuery}
          option={(agent) => ({ value: String(agent.id), label: fullName(agent) })}
          {...props}
        />
      )
    case 'inbox_id':
      return (
        <OfficeSelect
          query={inboxesQuery}
          option={({ id, name }) => ({ value: String(id), label: name })}
          {...props}
        />
      )
    case 'sla_policy_id':
      return (
        <OfficeSelect
          query={slaQuery}
          option={({ id, name }) => ({ value: String(id), label: name })}
          {...props}
        />
      )
    case 'status_id':
      return (
        <OfficeSelect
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
        <Select
          options={[
            { value: 'contact', label: t('globals.terms.contact') },
            { value: 'agent', label: t('globals.terms.agent') }
          ]}
          {...props}
        />
      )
    case 'channel':
      return (
        <Select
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

function Days({ value, onChange, invalid }: FieldProps) {
  const styles = useStyles()
  const [from, until] = readDays(value)
  return (
    <View style={styles.days}>
      <View style={styles.fill}>
        <DateField
          title={t('globals.terms.from')}
          placeholder={t('globals.terms.from')}
          value={from}
          invalid={invalid && !from}
          onChange={(day) => onChange(writeDays(day, until))}
        />
      </View>
      <View style={styles.fill}>
        <DateField
          title={t('app.filter.until')}
          placeholder={t('app.filter.until')}
          value={until}
          invalid={invalid && !until}
          onChange={(day) => onChange(writeDays(from, day))}
        />
      </View>
    </View>
  )
}

const useStyles = createStyles(() => ({
  days: { flexDirection: 'row', gap: space(2) },
  fill: { flex: 1 }
}))
