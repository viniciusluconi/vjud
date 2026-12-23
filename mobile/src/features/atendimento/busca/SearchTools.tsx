import { useQuery } from '@tanstack/react-query'
import { Pressable, View } from 'react-native'

import { agentsQuery, teamsQuery } from '@/api/people'
import type { SearchSort } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { Icon } from '@/icons/Icon'
import { shortDay } from '@/lib/dates'
import { fullName } from '@/lib/text'
import { createStyles, space } from '@/theme'
import { Badge } from '@/ui/Badge'
import { Button } from '@/ui/Button'
import { Select } from '@/ui/menus'
import { Text } from '@/ui/Text'
import { priorityLabel } from '../labels'
import { inboxesQuery, prioritiesQuery, tagsQuery } from '../queries'
import { countFilters, NO_FILTERS, UNASSIGNED, type SearchFilters } from './filters'
import { chooseFilters } from './FilterSheet'

const SORTS: Record<SearchSort, string> = {
  newest: t('conversation.sort.newestActivity'),
  oldest: t('conversation.sort.oldestActivity'),
  started_first: t('conversation.sort.startedFirst'),
  started_last: t('conversation.sort.startedLast')
}

interface Props {
  filters: SearchFilters
  onFilters: (filters: SearchFilters) => void
  sorts: SearchSort[]
  sort: SearchSort
  onSort: (sort: SearchSort) => void
}

/** SearchTools is what is over the results: the filters, with what is on, and the order. */
export function SearchTools({ filters, onFilters, sorts, sort, onSort }: Props) {
  const styles = useStyles()
  const count = countFilters(filters)
  const label = t('globals.terms.filter', 2)
  return (
    <View style={styles.tools}>
      <View style={styles.line}>
        <Pressable
          onPress={async () => {
            const chosen = await chooseFilters(filters)
            if (chosen) onFilters(chosen)
          }}
          hitSlop={2}
          accessibilityRole="button"
          accessibilityLabel={count ? `${label}, ${count}` : label}
          style={({ pressed }) => [styles.filter, pressed && styles.pressed]}
        >
          <Icon name="tune-outline-rounded" size={16} />
          <Text>{label}</Text>
          {count ? (
            <View>
              <Badge variant="secondary" label={String(count)} />
            </View>
          ) : null}
        </Pressable>
        <Select
          title={t('globals.messages.sortBy')}
          value={sort}
          options={sorts.map((value) => ({ value, label: SORTS[value] }))}
          onChange={onSort}
          style={styles.sort}
        />
      </View>
      {count ? <ActiveFilters filters={filters} onChange={onFilters} /> : null}
    </View>
  )
}

const day = (value: string) => (value ? shortDay(`${value}T12:00`) : '…')

/** Each filter that is on, with its own way to take it off. */
function ActiveFilters({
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
  const { inbox, assignee, priority, team, from, until } = filters

  const nameOf = (list: { id: number; name: string }[] | undefined, id: number) =>
    list?.find((item) => item.id === id)?.name ?? ''
  const chips: [label: string, without: Partial<SearchFilters>][] = []
  if (inbox) chips.push([nameOf(inboxes, inbox), { inbox: null }])
  if (assignee)
    chips.push([
      assignee === UNASSIGNED
        ? t('globals.terms.unassigned')
        : fullName(agents?.find((agent) => agent.id === assignee)),
      { assignee: null }
    ])
  if (priority) chips.push([priorityLabel(nameOf(priorities, priority)), { priority: null }])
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
          <Text color="secondaryForeground" numberOfLines={1} style={styles.chipText}>
            {label}
          </Text>
          <Icon name="close-rounded" size={16} color="secondaryForeground" />
        </Pressable>
      ))}
      <Button
        size="xs"
        variant="ghost"
        label={t('globals.messages.clearFilters')}
        onPress={() => onChange(NO_FILTERS)}
      />
    </View>
  )
}

const useStyles = createStyles((colors) => ({
  tools: { paddingHorizontal: space(4), paddingBottom: space(4), gap: space(3) },
  line: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  filter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    minHeight: 40,
    paddingHorizontal: space(3),
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.input
  },
  sort: { flex: 1 },
  pressed: { backgroundColor: colors.chatHover },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(1.5) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1),
    maxWidth: '100%',
    minHeight: 28,
    paddingHorizontal: space(2.5),
    borderRadius: 999,
    backgroundColor: colors.secondary
  },
  chipText: { flexShrink: 1 }
}))
