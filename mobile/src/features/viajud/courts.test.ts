import type { CourtList, CourtSystem } from '@/api/types/viajud'
import { courtsOf } from './courts'

const system = (id: string, fields: Partial<CourtSystem>): CourtSystem => ({
  id,
  nome: id,
  curto: 'eproc',
  tribunal: 'TJPR',
  software: 'eproc',
  configurado: true,
  grupo: '',
  grau: 1,
  ...fields
})

const systems = [
  system('projudi', { nome: 'Projudi (TJPR)', curto: 'Projudi', software: 'projudi' }),
  system('eproc_tjsc', { nome: 'eproc (TJSC)', tribunal: 'TJSC' }),
  system('eproc_tjsc_2g', { nome: 'eproc (TJSC)', tribunal: 'TJSC', grupo: 'eproc_tjsc', grau: 2 }),
  system('eproc_tjrs', { nome: 'eproc (TJRS)', tribunal: 'TJRS', configurado: false })
]
const lists = {
  projudi: { total: 36 },
  eproc_tjsc: { total: 10 },
  eproc_tjsc_2g: { total: 4 }
} as unknown as Record<string, CourtList>

const courts = courtsOf(systems, lists)

test('an appeal court comes on the list of its first instance', () => {
  expect(courts.desks.map(({ id }) => id)).toEqual(['projudi', 'eproc_tjsc', 'eproc_tjrs'])
  expect(courts.originsOf('eproc_tjsc')).toEqual(['eproc_tjsc', 'eproc_tjsc_2g'])
  expect(courts.totalOf('eproc_tjsc')).toBe(14)
})

test('only a court with an access is offered', () => {
  expect(courts.activeDesks.map(({ id }) => id)).toEqual(['projudi', 'eproc_tjsc'])
})

test('a court is named by what the server says, or by its id while it is not known', () => {
  expect(courts.labelOf('projudi')).toBe('TJPR · Projudi')
  expect(courts.nameOf('eproc_tjsc')).toBe('eproc (TJSC)')
  expect(courts.courtOf('eproc_tjsc')).toBe('TJSC')
  expect(courts.labelOf('outro')).toBe('outro')
  expect(courts.totalOf('outro')).toBe(0)
})
