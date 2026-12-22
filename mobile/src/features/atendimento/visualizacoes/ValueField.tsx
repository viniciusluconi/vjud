import { queryOptions, useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { Pressable, View } from 'react-native'

import { api } from '@/api/client'
import { agentsQuery, teamsQuery } from '@/api/people'
import type { SLAPolicy, Status } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { fullName } from '@/lib/text'
import { createStyles, radius, space } from '@/theme'
import { DateField } from '@/ui/DateField'
import { Input } from '@/ui/Input'
import { pickMany, Select, type Option } from '@/ui/menus'
import { PriorityIcon } from '@/ui/rows'
import { ErrorNote } from '@/ui/states'
import { Text } from '@/ui/Text'
import { channelLabel, priorityLabel } from '../labels'
import { inboxesQuery, prioritiesQuery, tagsQuery } from '../queries'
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
      return <Tags {...props} />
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
          placeholder={t('globals.terms.value')}
          autoCapitalize="none"
          autoCorrect={false}
        />
      )
    default:
      return null
  }
}

function Choice({ field, ...props }: { field: string } & FieldProps) {
  switch (field) {
    case 'priority_id':
      return (
        <FromServer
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
        <FromServer
          query={teamsQuery}
          option={({ id, name, emoji }) => ({
            value: String(id),
            label: [emoji, name].filter(Boolean).join(' ')
          })}
          {...props}
        />
      )
    case 'assigned_user_id':
      return (
        <FromServer
          query={agentsQuery}
          option={(agent) => ({ value: String(agent.id), label: fullName(agent) })}
          {...props}
        />
      )
    case 'inbox_id':
      return (
        <FromServer
          query={inboxesQuery}
          option={({ id, name }) => ({ value: String(id), label: name })}
          {...props}
        />
      )
    case 'sla_policy_id':
      return (
        <FromServer
          query={slaQuery}
          option={({ id, name }) => ({ value: String(id), label: name })}
          {...props}
        />
      )
    case 'status_id':
      return (
        <FromServer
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
        <Options
          options={[
            { value: 'contact', label: t('globals.terms.contact') },
            { value: 'agent', label: t('globals.terms.agent') }
          ]}
          {...props}
        />
      )
    case 'channel':
      return (
        <Options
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

function Options({
  options,
  loading,
  ...props
}: { options: Option<string>[]; loading?: boolean } & FieldProps) {
  return (
    <Select
      title={t('placeholders.selectValue')}
      placeholder={loading ? t('globals.terms.loading') : t('placeholders.selectValue')}
      disabled={loading}
      options={options}
      {...props}
    />
  )
}

/** FromServer chooses among what the office has registered. */
function FromServer<T>({
  query: options,
  option,
  ...props
}: {
  query: UseQueryOptions<T[], Error, T[], string[]>
  option: (item: T) => Option<string>
} & FieldProps) {
  const query = useQuery(options)
  if (query.isError && !query.data)
    return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
  return <Options options={query.data?.map(option) ?? []} loading={!query.data} {...props} />
}

function Days({ value, onChange, invalid }: FieldProps) {
  const styles = useStyles()
  const [from, until] = readDays(value)
  return (
    <View style={styles.days}>
      <View style={styles.fill}>
        <DateField
          title={t('app.filter.from')}
          placeholder={t('app.filter.from')}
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

function Tags({ value, onChange, invalid }: FieldProps) {
  const styles = useStyles()
  const query = useQuery(tagsQuery)
  const chosen = readTags(value)
  const { data: tags } = query
  if (query.isError && !tags)
    return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
  const names = tags?.filter((tag) => chosen.includes(tag.id)).map((tag) => tag.name)
  return (
    <Pressable
      disabled={!tags}
      accessibilityRole="combobox"
      accessibilityLabel={t('placeholders.selectTags')}
      accessibilityValue={{ text: names?.join(', ') }}
      onPress={async () => {
        const picked = await pickMany({
          title: t('placeholders.selectTags'),
          options: (tags ?? []).map(({ id, name }) => ({ value: id, label: name })),
          selected: chosen,
          empty: t('conversation.noLabels')
        })
        if (picked) onChange(writeTags(picked))
      }}
      style={({ pressed }) => [styles.tags, invalid && styles.invalid, pressed && styles.pressed]}
    >
      <Text
        size="base"
        color={names?.length ? 'foreground' : 'mutedForeground'}
        style={styles.fill}
      >
        {names?.join(', ') || t(tags ? 'placeholders.selectTags' : 'globals.terms.loading')}
      </Text>
      <Icon name="unfold-more-rounded" size={16} color="mutedForeground" />
    </Pressable>
  )
}

const useStyles = createStyles((colors) => ({
  days: { flexDirection: 'row', gap: space(2) },
  fill: { flex: 1 },
  tags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 40,
    paddingHorizontal: space(3.5),
    // As tall as the other fields while the names fit in one line.
    paddingVertical: 7,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.input
  },
  invalid: { borderColor: colors.destructive },
  pressed: { backgroundColor: colors.chatHover }
}))
