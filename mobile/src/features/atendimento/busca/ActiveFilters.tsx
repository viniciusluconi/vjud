import { useQuery } from '@tanstack/react-query'
import { Pressable, View } from 'react-native'

import { agentsQuery, teamsQuery } from '@/api/people'
import type { SearchSort } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { shortDay } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { MARGIN, createStyles, greyFill, space } from '@/theme'
import { Button } from '@/ui/Button'
import { Text } from '@/ui/Text'
import { priorityLabel } from '../labels'
import { inboxesQuery, prioritiesQuery, tagsQuery } from '../queries'
import { NO_FILTERS, UNASSIGNED, type SearchFilters } from './filters'

export const SORTS: Record<SearchSort, string> = {
  newest: t('conversation.sort.newestActivity'),
  oldest: t('conversation.sort.oldestActivity'),
  started_first: t('conversation.sort.startedFirst'),
  started_last: t('conversation.sort.startedLast')
}

const day = (value: string) => (value ? shortDay(`${value}T12:00`) : '…')

/** ActiveFilters are the filters that are on and another order, each with its own way to take it off. */
export function ActiveFilters({
  filters,
  onChange
}: {
  filters: SearchFilters
  onChange: (filters: SearchFilters) => void
}) {
  const styles = useStyles()
  const inboxes = useQuery(inboxesQuery).data
  const agents = useQuery(agentsQuery).data
  const priorities = useQuery(prioritiesQuery).data
  const teams = useQuery(teamsQuery).data
  const tags = useQuery(tagsQuery).data
  const { inbox, assignee, priority, team, from, until, sort } = filters

  const nameOf = (list: { id: number; name: string }[] | undefined, id: number) =>
    list?.find((item) => item.id === id)?.name ?? ''
  const chips: [label: string, without: Partial<SearchFilters>][] = []
  if (sort !== NO_FILTERS.sort) chips.push([SORTS[sort], { sort: NO_FILTERS.sort }])
  if (inbox) chips.push([nameOf(inboxes, inbox), { inbox: null }])
  if (assignee)
    chips.push([
      assignee === UNASSIGNED
        ? t('globals.terms.unassigned')
        : fullName(agents?.find((agent) => agent.id === assignee)),
      { assignee: null }
    ])
  if (priority)
    chips.push([
      `${t('globals.terms.priority')}: ${priorityLabel(nameOf(priorities, priority))}`,
      { priority: null }
    ])
  if (team)
    chips.push([
      team === UNASSIGNED
        ? `${t('globals.terms.team')}: ${t('globals.terms.none')}`
        : nameOf(teams, team),
      { team: null }
    ])
  for (const tag of filters.tags)
    chips.push([nameOf(tags, tag), { tags: filters.tags.filter((id) => id !== tag) }])
  if (from || until) chips.push([`${day(from)} – ${day(until)}`, { from: '', until: '' }])
  if (!chips.length) return null

  return (
    <View style={styles.chips}>
      {chips.map(([label, without]) => (
        <Pressable
          key={label}
          onPress={() => onChange({ ...filters, ...without })}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          accessibilityLabel={`${t('globals.terms.remove')} ${label}`}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
        >
          <Text numberOfLines={1} style={styles.label}>
            {label}
          </Text>
          <Icon name="close-rounded" size={12} color="mutedForeground" />
        </Pressable>
      ))}
      {chips.length > 1 ? (
        <Button
          size="xs"
          variant="ghost"
          label={t('globals.messages.clearFilters')}
          onPress={() => onChange(NO_FILTERS)}
        />
      ) : null}
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space(2),
    paddingHorizontal: MARGIN,
    paddingTop: space(3)
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    maxWidth: '100%',
    minHeight: 28,
    paddingHorizontal: space(3),
    borderRadius: 999,
    backgroundColor: greyFill(colors)
  },
  label: { flexShrink: 1 },
  pressed: { opacity: 0.6 }
}))
