import { describe, expect, it } from 'vitest'
import { groupByPeriod, sentAt } from './sentDates'

const now = new Date(2026, 11, 24, 15, 0)
const labels = { now, locale: 'pt-BR', today: 'Hoje', yesterday: 'Ontem', lastWeek: 'Semana passada' }
const at = (...parts) => ({ created_at: new Date(...parts).toISOString() })
const plain = (text) => text.replace(/\s/g, ' ')

describe('groupByPeriod', () => {
  it('names the periods as WhatsApp does', () => {
    const groups = groupByPeriod(
      [
        at(2026, 11, 24, 9),
        at(2026, 11, 23, 23, 59),
        at(2026, 11, 22, 8),
        at(2026, 11, 17, 0, 1),
        at(2026, 11, 16, 23),
        at(2026, 10, 3),
        { created_at: 'nothing' }
      ],
      labels
    )
    expect(groups.map((g) => [g.key, g.title, plain(g.range), g.items.length])).toEqual([
      ['today', '', '', 1],
      ['yesterday', 'Ontem', '23 de dezembro de 2026', 1],
      ['week', 'Semana passada', expect.stringMatching(/^17 ?[–-] ?22 de dezembro de 2026$/), 2],
      ['2026-11', 'dezembro', expect.stringMatching(/^1 ?[–-] ?31 de dezembro de 2026$/), 1],
      ['2026-10', 'novembro', expect.stringMatching(/^1 ?[–-] ?30 de novembro de 2026$/), 1]
    ])
  })

  it('writes both dates of a period where the engine has no ranges', () => {
    const { formatRange } = Intl.DateTimeFormat.prototype
    Intl.DateTimeFormat.prototype.formatRange = undefined
    const [group] = groupByPeriod([at(2026, 10, 3)], labels)
    Intl.DateTimeFormat.prototype.formatRange = formatRange
    expect(group.range).toBe('1 de novembro de 2026 – 30 de novembro de 2026')
  })
})

describe('sentAt', () => {
  it.each([
    [[2026, 11, 24, 15, 5], 'Hoje', '15:05'],
    [[2026, 11, 23, 7, 30], 'Ontem', '07:30'],
    [[2026, 11, 22, 13, 19], '22/12/2026', '13:19']
  ])('dates %j', (parts, date, time) => {
    expect(sentAt(new Date(...parts), labels)).toEqual({ date, time })
  })

  it('leaves out what is not a date', () => expect(sentAt('', labels)).toBeNull())
})
