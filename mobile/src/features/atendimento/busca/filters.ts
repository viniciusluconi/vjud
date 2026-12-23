import { queryClient } from '@/api/queries'
import type {
  ConversationListItem,
  FilterLeaf,
  FilterOperator,
  SearchSort
} from '@/api/types/atendimento'
import { formatDay } from '@/lib/dates'
import { cameBy } from '../lista/listData'
import { prioritiesQuery, tagsQuery } from '../queries'

/** Stands for conversations without an agent, or without a team. */
export const UNASSIGNED = 'none'

export interface SearchFilters {
  inbox: number | null
  assignee: number | typeof UNASSIGNED | null
  priority: number | null
  team: number | typeof UNASSIGNED | null
  tags: number[]
  /** The days the conversation began, "2026-12-22"; either end may be empty. */
  from: string
  until: string
  sort: SearchSort
}

export const NO_FILTERS: SearchFilters = {
  inbox: null,
  assignee: null,
  priority: null,
  team: null,
  tags: [],
  from: '',
  until: '',
  sort: 'newest'
}

/** countFilters is how many filters are on; the two dates are one, and so is another order. */
export const countFilters = ({
  inbox,
  assignee,
  priority,
  team,
  tags,
  from,
  until,
  sort
}: SearchFilters) =>
  [inbox, assignee, priority, team, tags.length, from || until, sort !== NO_FILTERS.sort].filter(
    Boolean
  ).length

const FIRST_DAY = '1900-01-01'
const LAST_DAY = '2999-12-31'

/** daysOf gives both ends of the days chosen, the earlier first. */
const daysOf = ({ from, until }: SearchFilters) =>
  [from || FIRST_DAY, until || LAST_DAY].sort() as [string, string]

/** filtersParam writes the filters as the server reads them. Undefined when there is none. */
export function filtersParam(filters: SearchFilters): string | undefined {
  const { inbox, assignee, priority, team, tags } = filters
  const rules: FilterLeaf[] = []
  const add = (field: string, operator: FilterOperator, value: string | number = '') =>
    rules.push({ model: 'conversations', field, operator, value: String(value) })
  const addAssignment = (field: string, value: SearchFilters['team']) => {
    if (value === UNASSIGNED) add(field, 'not set')
    else if (value) add(field, 'equals', value)
  }

  if (priority) add('priority_id', 'equals', priority)
  if (inbox) add('inbox_id', 'equals', inbox)
  addAssignment('assigned_user_id', assignee)
  addAssignment('assigned_team_id', team)
  if (tags.length) add('tags', 'contains', JSON.stringify(tags))
  if (filters.from || filters.until) add('created_at', 'between', daysOf(filters).join(','))
  return rules.length ? JSON.stringify(rules) : undefined
}

/** passes tells whether a conversation of the lists is within the filters, as the server tells of the ones it finds. */
export function passes(row: ConversationListItem, filters: SearchFilters): boolean {
  const { inbox, assignee, priority, team, tags } = filters
  const isWith = (chosen: SearchFilters['team'], id: number | null) =>
    !chosen || (chosen === UNASSIGNED ? !id : id === chosen)
  const nameOf = (id: number, list: { id: number; name: string }[] | undefined) =>
    list?.find((item) => item.id === id)?.name
  const [first, last] = daysOf(filters)
  const day = formatDay(row.created_at, 'yyyy-MM-dd')
  return (
    (!inbox || cameBy(row, inbox)) &&
    isWith(assignee, row.assigned_user_id) &&
    isWith(team, row.assigned_team_id) &&
    // A row brings the names of the priority and of the tags.
    (!priority ||
      nameOf(priority, queryClient.getQueryData(prioritiesQuery.queryKey)) === row.priority) &&
    (!tags.length ||
      tags.some((tag) =>
        row.tags.includes(nameOf(tag, queryClient.getQueryData(tagsQuery.queryKey)) ?? '')
      )) &&
    first <= day &&
    day <= last
  )
}
