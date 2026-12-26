import type { FilterGroup, FilterLeaf, FilterOperator, Filters } from '@/api/types/atendimento'
import { t, type TextKey } from '@/i18n'

// The filters of a view as the person edits them: groups of conditions, and how the groups go together. It is
// the only shape the web's form writes; the server also keeps older ones, which are read into it.

export type Logic = 'AND' | 'OR'

export interface Condition {
  /** Tells one from another on the screen. It is not sent. */
  key: string
  /** Kept from a stored filter; otherwise the field says it. */
  model?: FilterLeaf['model']
  field: string
  operator: FilterOperator | ''
  /** As the server keeps it: an id, a text, a day, two days split by a comma, or tags' ids in JSON. */
  value: string
}

export interface Group {
  key: string
  logic: Logic
  conditions: Condition[]
}

export interface FilterTree {
  logic: Logic
  groups: Group[]
}

export const MAX_GROUPS = 10

let nextKey = 1
const newKey = () => String(nextKey++)

export const newCondition = (): Condition => ({ key: newKey(), field: '', operator: '', value: '' })
export const newGroup = (): Group => ({ key: newKey(), logic: 'AND', conditions: [newCondition()] })
export const newTree = (): FilterTree => ({ logic: 'AND', groups: [newGroup()] })

// ---------------------------------------------------------------- fields

export type FieldKind = 'choice' | 'text' | 'exactText' | 'date' | 'tags'

interface FieldSpec {
  name: string
  kind: FieldKind
  model?: FilterLeaf['model']
  /** Only read: conversations no longer have it, but older views may ask for it. */
  retired?: boolean
}

const FIELDS: Record<string, FieldSpec> = {
  priority_id: { name: t('globals.terms.priority'), kind: 'choice' },
  assigned_team_id: { name: t('globals.terms.team'), kind: 'choice' },
  assigned_user_id: { name: t('globals.terms.assignee'), kind: 'choice' },
  inbox_id: { name: t('globals.terms.inbox'), kind: 'choice' },
  tags: { name: t('globals.terms.tag', 2), kind: 'tags' },
  created_at: { name: t('globals.terms.createdAt'), kind: 'date' },
  waiting_since: { name: t('globals.terms.waitingSince'), kind: 'date' },
  last_message_at: { name: t('globals.terms.lastMessageAt'), kind: 'date' },
  last_interaction_at: { name: t('globals.terms.lastInteractionAt'), kind: 'date' },
  next_sla_deadline_at: { name: t('globals.terms.nextSlaDeadline'), kind: 'date' },
  email: { name: t('globals.terms.contactEmail'), kind: 'text', model: 'users' },
  external_user_id: {
    name: t('globals.terms.contactExternalId'),
    kind: 'exactText',
    model: 'users'
  },
  last_interaction_sender: { name: t('globals.terms.lastInteractionBy'), kind: 'choice' },
  sla_policy_id: { name: t('globals.terms.slaPolicy'), kind: 'choice' },
  channel: { name: t('globals.terms.channel'), kind: 'choice', model: 'inboxes' },
  status_id: { name: t('globals.terms.status'), kind: 'choice', retired: true }
}

export const kindOf = (field: string): FieldKind | undefined => FIELDS[field]?.kind

/** fieldOptions lists what a condition can be about, and what it already is. */
export const fieldOptions = (current: string) =>
  Object.entries(FIELDS)
    .filter(([field, { retired }]) => !retired || field === current)
    .map(([value, { name }]) => ({ value, label: name }))

// ---------------------------------------------------------------- operators

const OPERATORS: Record<FieldKind, FilterOperator[]> = {
  choice: ['equals', 'not equals', 'set', 'not set'],
  text: ['equals', 'not equals', 'set', 'not set', 'contains', 'not contains'],
  exactText: ['equals', 'not equals', 'set', 'not set'],
  date: ['equals', 'not equals', 'set', 'not set', 'greater than', 'less than', 'between'],
  tags: ['contains', 'not contains', 'set', 'not set']
}

const OPERATOR_NAMES: Partial<Record<FilterOperator, TextKey>> = {
  equals: 'filter.operator.equals',
  'not equals': 'filter.operator.notEquals',
  set: 'filter.operator.set',
  'not set': 'filter.operator.notSet',
  contains: 'filter.operator.contains',
  'not contains': 'filter.operator.notContains',
  'greater than': 'filter.operator.after',
  'less than': 'filter.operator.before',
  between: 'filter.operator.between'
}

const TAG_OPERATOR_NAMES: Partial<Record<FilterOperator, TextKey>> = {
  contains: 'filter.containsAnyOf',
  'not contains': 'filter.containsNoneOf'
}

export function operatorOptions(kind: FieldKind) {
  const names = kind === 'tags' ? { ...OPERATOR_NAMES, ...TAG_OPERATOR_NAMES } : OPERATOR_NAMES
  return OPERATORS[kind].map((value) => ({ value, label: t(names[value]!) }))
}

export const takesValue = (operator: Condition['operator']) =>
  operator !== '' && operator !== 'set' && operator !== 'not set'

// ---------------------------------------------------------------- editing

/** withField changes what a condition is about, which empties the rest of it. */
export const withField = (condition: Condition, field: string): Condition =>
  field === condition.field ? condition : { key: condition.key, field, operator: '', value: '' }

/** withOperator keeps the value, except between one day and two. */
export function withOperator(condition: Condition, operator: FilterOperator): Condition {
  const keeps = (condition.operator === 'between') === (operator === 'between')
  return { ...condition, operator, value: keeps ? condition.value : '' }
}

export const readTags = (value: string): number[] => {
  try {
    const ids: unknown = JSON.parse(value)
    return Array.isArray(ids) ? ids.map(Number).filter(Boolean) : []
  } catch {
    return []
  }
}
export const writeTags = (ids: number[]) => (ids.length ? JSON.stringify(ids) : '')

/** readDays splits the two days of a range; either may still be missing. */
export const readDays = (value: string): [string, string] => {
  const [from = '', until = ''] = value.split(',')
  return [from, until]
}
/** writeDays joins them, the earlier first. */
export function writeDays(from: string, until: string) {
  if (!from && !until) return ''
  return until && from > until ? `${until},${from}` : `${from},${until}`
}

export function isComplete({ field, operator, value }: Condition): boolean {
  if (!field || !operator) return false
  if (!takesValue(operator)) return true
  if (kindOf(field) === 'tags') return readTags(value).length > 0
  if (operator === 'between') return readDays(value).every(Boolean)
  return value.trim() !== ''
}

// ---------------------------------------------------------------- the server's shape

const isGroup = (rule: FilterGroup | FilterLeaf): rule is FilterGroup => 'rules' in rule

const leavesOf = (rule: FilterGroup | FilterLeaf): FilterLeaf[] =>
  isGroup(rule) ? rule.rules.flatMap(leavesOf) : [rule]

const conditionOf = ({ model, field, operator, value }: FilterLeaf): Condition => ({
  key: newKey(),
  model,
  field,
  operator,
  value: value ?? ''
})

const groupOf = (logic: Logic, leaves: FilterLeaf[]): Group => ({
  key: newKey(),
  logic,
  conditions: leaves.map(conditionOf)
})

/** readFilters turns the filters of a view into groups. Conditions loose beside groups form the first one. */
export function readFilters(filters: Filters | null | undefined): FilterTree {
  if (!filters) return newTree()
  if (Array.isArray(filters)) {
    return { logic: 'AND', groups: filters.length ? [groupOf('AND', filters)] : [newGroup()] }
  }
  const { logic, rules } = filters
  const loose = rules.filter((rule): rule is FilterLeaf => !isGroup(rule))
  const groups = [
    ...(loose.length ? [groupOf(logic, loose)] : []),
    ...rules.filter(isGroup).map((group) => groupOf(group.logic, leavesOf(group)))
  ].filter((group) => group.conditions.length)
  return { logic, groups: groups.length ? groups : [newGroup()] }
}

/** writeFilters gives them back as the web writes them. */
export const writeFilters = ({ logic, groups }: FilterTree): FilterGroup => ({
  logic,
  rules: groups.map((group) => ({
    logic: group.logic,
    rules: group.conditions.map(({ model, field, operator, value }) => ({
      model: model ?? FIELDS[field]?.model ?? 'conversations',
      field,
      operator: operator as FilterOperator,
      value: takesValue(operator) ? value.trim() : ''
    }))
  }))
})
