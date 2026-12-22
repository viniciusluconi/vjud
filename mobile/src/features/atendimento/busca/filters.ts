import type { FilterLeaf, FilterOperator } from '@/api/types/atendimento'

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
}

export const NO_FILTERS: SearchFilters = {
  inbox: null,
  assignee: null,
  priority: null,
  team: null,
  tags: [],
  from: '',
  until: ''
}

/** countFilters is how many filters are on; the two dates are one. */
export const countFilters = ({
  inbox,
  assignee,
  priority,
  team,
  tags,
  from,
  until
}: SearchFilters) =>
  [inbox, assignee, priority, team, tags.length, from || until].filter(Boolean).length

const FIRST_DAY = '1900-01-01'
const LAST_DAY = '2999-12-31'

/** filtersParam writes the filters as the server reads them. Undefined when there is none. */
export function filtersParam(filters: SearchFilters): string | undefined {
  const { inbox, assignee, priority, team, tags, from, until } = filters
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
  if (from || until)
    add('created_at', 'between', [from || FIRST_DAY, until || LAST_DAY].sort().join(','))
  return rules.length ? JSON.stringify(rules) : undefined
}
