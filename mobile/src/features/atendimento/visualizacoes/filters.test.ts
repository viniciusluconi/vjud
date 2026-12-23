import type { FilterLeaf, Filters } from '@/api/types/atendimento'
import {
  fieldOptions,
  isComplete,
  newCondition,
  readDays,
  readFilters,
  readTags,
  withField,
  withOperator,
  writeDays,
  writeFilters,
  writeTags,
  type Condition
} from './filters'

const leaf = (change: Partial<FilterLeaf> = {}): FilterLeaf => ({
  model: 'conversations',
  field: 'priority_id',
  operator: 'equals',
  value: '3',
  ...change
})
const condition = (change: Partial<Condition>): Condition => ({ ...newCondition(), ...change })
const rewritten = (filters: Filters) => writeFilters(readFilters(filters))

describe('the filters of a stored view', () => {
  test('come back the same when nothing changes', () => {
    const stored: Filters = {
      logic: 'OR',
      rules: [
        {
          logic: 'AND',
          rules: [leaf(), leaf({ field: 'tags', operator: 'contains', value: '[3,7]' })]
        },
        { logic: 'OR', rules: [leaf({ model: 'users', field: 'email', value: 'a@b.invalid' })] }
      ]
    }
    expect(rewritten(stored)).toEqual(stored)
  })

  test('written in the older shapes, become groups with the same meaning', () => {
    expect(rewritten([leaf(), leaf({ value: '2' })])).toEqual({
      logic: 'AND',
      rules: [{ logic: 'AND', rules: [leaf(), leaf({ value: '2' })] }]
    })
    // Loose conditions beside a group: this one and (that or that).
    expect(
      rewritten({
        logic: 'AND',
        rules: [{ logic: 'OR', rules: [leaf({ value: '1' }), leaf({ value: '2' })] }, leaf()]
      })
    ).toEqual({
      logic: 'AND',
      rules: [
        { logic: 'AND', rules: [leaf()] },
        { logic: 'OR', rules: [leaf({ value: '1' }), leaf({ value: '2' })] }
      ]
    })
  })

  test('keep a condition the app does not know', () => {
    const unknown = leaf({ model: 'conversation_statuses', field: 'name', value: 'Open' })
    expect(rewritten([unknown])).toEqual({
      logic: 'AND',
      rules: [{ logic: 'AND', rules: [unknown] }]
    })
  })

  test('without any, start with one to fill in', () => {
    for (const nothing of [null, [], { logic: 'AND' as const, rules: [] }]) {
      const { groups } = readFilters(nothing)
      expect(groups).toHaveLength(1)
      expect(groups[0]!.conditions).toHaveLength(1)
      expect(isComplete(groups[0]!.conditions[0]!)).toBe(false)
    }
  })
})

test('the server gets where each field lives', () => {
  const [group] = readFilters(null).groups
  const fields = ['channel', 'external_user_id', 'created_at'].map((field) =>
    condition({ field, operator: 'set' })
  )
  const written = writeFilters({ logic: 'AND', groups: [{ ...group!, conditions: fields }] })
  expect(JSON.stringify(written)).toMatch(
    /inboxes.*channel.*users.*external.*conversations.*created/
  )
})

test('a condition is only complete with what its comparison needs', () => {
  expect(isComplete(condition({ field: 'email' }))).toBe(false)
  expect(isComplete(condition({ field: 'email', operator: 'set' }))).toBe(true)
  expect(isComplete(condition({ field: 'email', operator: 'contains', value: '  ' }))).toBe(false)
  expect(isComplete(condition({ field: 'tags', operator: 'contains', value: '[]' }))).toBe(false)
  expect(isComplete(condition({ field: 'tags', operator: 'contains', value: '[2]' }))).toBe(true)
  const between = { field: 'created_at', operator: 'between' as const }
  expect(isComplete(condition({ ...between, value: '2026-12-01,' }))).toBe(false)
  expect(isComplete(condition({ ...between, value: '2026-12-01,2026-12-31' }))).toBe(true)
})

test('another field empties the rest, and one day does not become two', () => {
  const day = condition({ field: 'created_at', operator: 'equals', value: '2026-12-01' })
  expect(withField(day, 'tags')).toMatchObject({ field: 'tags', operator: '', value: '' })
  expect(withField(day, 'created_at')).toBe(day)
  expect(withOperator(day, 'less than').value).toBe('2026-12-01')
  expect(withOperator(day, 'between').value).toBe('')
})

test('two days go in order, whichever was chosen first', () => {
  expect(writeDays('2026-12-31', '2026-12-01')).toBe('2026-12-01,2026-12-31')
  expect(readDays(writeDays('', '2026-12-01'))).toEqual(['', '2026-12-01'])
  expect(writeDays('', '')).toBe('')
})

test('tags are kept by number', () => {
  expect(readTags('["3",7]')).toEqual([3, 7])
  expect(readTags('acordo')).toEqual([])
  expect(writeTags([3, 7])).toBe('[3,7]')
  expect(writeTags([])).toBe('')
})

test('the status, which conversations no longer have, only shows where a view already asks for it', () => {
  const names = (current: string) => fieldOptions(current).map((option) => option.label)
  expect(names('')).not.toContain('Status')
  expect(names('status_id')).toContain('Status')
})
