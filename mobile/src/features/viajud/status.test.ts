import type { CourtList } from '@/api/types/viajud'
import * as rules from '@/shared/viajud'
import { COURTS, courtList } from '../../../testes/viajud'
import { courtsOf } from './courts'
import * as status from './status'

const courts = (lists: Record<string, CourtList>) => courtsOf(COURTS, lists)
const writer = { canWrite: true }
const PROJUDI = 'Projudi (TJPR)'

const suspenso = { tipo: 'senha', mensagem: 'Senha recusada.', retomar_em: null, manual: true }
const lost = courtList({ navegador: null })
const reading = courtList({
  atualizando: true,
  navegador: { mensagem: 'Projudi (Advogado): 100 de 240 intimações carregadas…' }
})
const waiting = courtList({ auto: { na_fila: true } })
const stopped = courtList({ navegador: { suspenso } })
const failed = courtList({ mensagem: 'erro', avisos: ['O eproc está fora do ar.'] })

const NOW = new Date('2026-12-22T17:00:00Z')
const { everyListIsBusy } = status
const homeStatus = (all: Parameters<typeof status.homeStatus>[0]) => status.homeStatus(all, NOW)
const listStatus = (list: CourtList, system: string, who: { canWrite: boolean }) =>
  status.listStatus(list, system, who, NOW)

test('the home is only as current as the list read longest ago', () => {
  const older = courtList({
    atualizado_em: '2026-12-21T19:30:00Z',
    auto: { proxima_auto: '2026-12-22T18:30:00Z' }
  })
  expect(homeStatus(courts({ projudi: courtList(), eproc: older }))).toEqual({
    text: 'Listas atualizadas 21/12 às 16:30',
    more: 'Próxima leitura automática às 14:05'
  })
})

test('a list being read comes before one that waits, also when it is of an appeal court', () => {
  expect(homeStatus(courts({ projudi: courtList(), eproc: waiting }))).toMatchObject({
    busy: true,
    text: 'As listas serão atualizadas em instantes…'
  })
  expect(homeStatus(courts({ projudi: waiting, eproc_tjpr_2g: reading }))).toMatchObject({
    busy: true,
    text: 'Atualizando a lista do eproc (TJPR)…'
  })
})

test('nothing is said of a list before it is known, nor of a court without an access', () => {
  expect(homeStatus(courts({}))).toBeNull()
  expect(homeStatus(courts({ eproc_tjrs: courtList() }))).toBeNull()
  const without = courtList({
    atualizado_em: '2026-01-02T12:00:00Z',
    navegador: { configurado: false }
  })
  expect(homeStatus(courts({ projudi: courtList(), eproc: without }))?.text).toBe(
    'Listas atualizadas hoje às 13:05'
  )
})

test('a server that lost the courts is not taken for one without access', () => {
  const all = courts({ projudi: lost, eproc: lost, eproc_tjpr_2g: lost, eproc_tjsc: lost })
  const text = expect.stringContaining('sem comunicação com os tribunais')
  expect(homeStatus(all)).toEqual({
    color: 'warningText',
    text,
    more: 'Listas atualizadas hoje às 13:05'
  })
  expect(listStatus(lost, PROJUDI, writer)).toEqual({
    color: 'warningText',
    text,
    more: 'Última leitura completa: hoje às 13:05',
    warnings: []
  })
})

test('asking for every list only stops while all of them are busy', () => {
  expect(everyListIsBusy(courts({}))).toBe(false)
  expect(everyListIsBusy(courts({ projudi: reading, eproc: courtList() }))).toBe(false)
  expect(everyListIsBusy(courts({ projudi: reading, eproc: waiting }))).toBe(true)
})

test('a failed reading says why, how old the list is and when it is tried again', () => {
  expect(listStatus(failed, 'eproc (TJSC)', writer)).toEqual({
    color: 'destructive',
    text: 'Não foi possível atualizar a lista: O eproc está fora do ar.',
    more: 'Última leitura completa: hoje às 13:05 · Próxima leitura automática às 14:05',
    warnings: []
  })
})

test('an incomplete reading says when and why, and keeps what else the court warned about', () => {
  const partial = courtList({
    mensagem: 'parcial',
    tentativa_em: '2026-12-22T16:55:00Z',
    avisos: ['O Projudi mostrou 100 de 240 intimações.', 'Um processo sem número.']
  })
  expect(listStatus(partial, PROJUDI, writer)).toEqual({
    color: 'warningText',
    text: 'Leitura incompleta hoje às 13:55: O Projudi mostrou 100 de 240 intimações.',
    more: 'Última leitura completa: hoje às 13:05 · Próxima leitura automática às 14:05',
    warnings: ['Um processo sem número.']
  })
  // The very first reading, and without a reason.
  expect(listStatus({ ...partial, atualizado_em: null, avisos: [] }, PROJUDI, writer)).toEqual({
    color: 'warningText',
    text: 'Leitura incompleta hoje às 13:55: o tribunal não mostrou a lista inteira.',
    more: 'Próxima leitura automática às 14:05',
    warnings: []
  })
})

test('a state that the web gets first still tells how old the list is', () => {
  jest.spyOn(rules, 'listState').mockReturnValueOnce('outro' as never)
  expect(listStatus(courtList(), PROJUDI, writer).text).toBe(
    'Lista do Projudi (TJPR) atualizada hoje às 13:05'
  )
})

test('a stopped login says why, promises no reading and asks for the access to be fixed', () => {
  expect(listStatus(stopped, PROJUDI, writer)).toEqual({
    color: 'destructive',
    access: true,
    text: 'Senha recusada.',
    more: 'Última leitura completa: hoje às 13:05',
    warnings: []
  })
})

test('a list being read says how far it is, without repeating the court', () => {
  expect(listStatus(reading, PROJUDI, writer).text).toBe(
    'Atualizando a lista do Projudi (TJPR)… 100 de 240 intimações carregadas…'
  )
})

test('a list never read only tells to use the button to who has it', () => {
  const never = courtList({ atualizado_em: null, mensagem: null })
  expect(listStatus(never, PROJUDI, writer).text).toMatch(/Use “Atualizar lista”/)
  expect(listStatus(never, PROJUDI, { canWrite: false }).text).toBe('Ainda não lida')
})

test('the warnings of a good reading come with it', () => {
  const partial = courtList({ avisos: ['Carregadas 100 de 240 intimações.'] })
  expect(listStatus(partial, PROJUDI, writer)).toEqual({
    text: 'Lista do Projudi (TJPR) atualizada hoje às 13:05',
    more: 'Próxima leitura automática às 14:05',
    warnings: ['Carregadas 100 de 240 intimações.']
  })
})
