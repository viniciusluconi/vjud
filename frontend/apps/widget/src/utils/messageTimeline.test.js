import { describe, expect, test } from 'vitest'
import { messageTimeline } from './messageTimeline.js'

const at = (seconds) => new Date(Date.UTC(2026, 11, 23, 12, 0, seconds)).toISOString()
const message = (uuid, seconds, type, id) => ({ uuid, created_at: at(seconds), author: { id, type } })
const assigned = (type, name, seconds) => ({ type, name, created_at: at(seconds) })
const labels = (rows) => rows.map((row) => row.message?.uuid || `${row.assignment.type} ${row.assignment.name}`)

describe('messageTimeline', () => {
  test('puts assignment lines where they happened, above a message of the same instant', () => {
    const rows = messageTimeline(
      [message('question', 0, 'visitor', 9), message('reply', 8, 'agent', 2)],
      [assigned('assigned', 'Renata Sampaio', 3), assigned('unassigned', 'Renata Sampaio', 8), assigned('assigned', 'Caio Viana', 8)]
    )
    expect(labels(rows)).toEqual(['question', 'assigned Renata Sampaio', 'unassigned Renata Sampaio', 'assigned Caio Viana', 'reply'])
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
  })

  test('keeps lines newer than every message at the end', () => {
    expect(labels(messageTimeline([message('question', 0, 'visitor', 9)], [assigned('assigned', 'Caio Viana', 3)])))
      .toEqual(['question', 'assigned Caio Viana'])
  })

  test('never groups a visitor with a teammate of the same ID, nor across an assignment line', () => {
    const mixed = messageTimeline([message('a', 0, 'visitor', 2), message('b', 1, 'agent', 2)])
    expect(mixed[0].groupWithNext).toBe(false)
    const split = messageTimeline([message('a', 0, 'agent', 2), message('b', 5, 'agent', 2)], [assigned('assigned', 'Caio Viana', 3)])
    expect(split[0].groupWithNext).toBe(false)
    const together = messageTimeline([message('a', 0, 'agent', 2), message('b', 5, 'agent', 2)])
    expect(together[0].groupWithNext).toBe(true)
  })

  test('works without assignment lines', () => {
    expect(labels(messageTimeline([message('a', 0, 'visitor', 1)], undefined))).toEqual(['a'])
    expect(messageTimeline([], null)).toEqual([])
  })
})
