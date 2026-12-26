import { describe, expect, it } from 'vitest'
import {
  courtDay,
  daysUntil,
  describeUpcoming,
  describeWhen,
  isoDayToBR,
  officeClock,
  parseCourtDate,
  parseInstant
} from './dates'
import { cleanProgress, courtUnitName, fileExtension, templateName, titleCase } from './text'

const now = new Date('2026-12-22T17:30:00Z') // 14:30 at the office

describe('dates', () => {
  it('keeps the office’s calendar', () => {
    expect(officeClock(new Date('2026-12-22T01:00:00Z'))).toEqual({
      day: '2026-12-21',
      time: '22:00'
    })
    expect(daysUntil(parseCourtDate('22/12/2026'), new Date('2026-12-23T01:00:00Z'))).toBe(0)
    expect(daysUntil(parseCourtDate('21/12/2026 23:59'), now)).toBe(-1)
    expect(daysUntil(null, now)).toBeNull()
  })

  it('reads instants with and without an offset', () => {
    expect(parseInstant('2026-12-22 17:30:00').getTime()).toBe(now.getTime())
    expect(parseInstant('2026-12-22T14:30:00-03:00').getTime()).toBe(now.getTime())
    expect(parseInstant('22/12/2026')).toBeNull()
  })

  it('writes instants the short way', () => {
    expect(describeWhen('2026-12-22T17:00:00Z', now)).toEqual({
      key: 'viajud.when.today',
      params: { time: '14:00' }
    })
    expect(describeWhen('2026-12-01T12:05:00Z', now).params).toEqual({
      date: '01/12',
      time: '09:05'
    })
    expect(describeWhen('2025-12-01T12:05:00Z', now).params.date).toBe('01/12/2025')
    expect(describeWhen('x', now)).toBeNull()
    expect(describeUpcoming('2026-12-22T18:00:00Z', now).key).toBe('viajud.when.at')
    expect(describeUpcoming('2026-12-23T09:00:00Z', now).key).toBe('viajud.when.tomorrow')
  })

  it('takes the day out of texts and ISO values', () => {
    expect(courtDay('até 05/01/2027 23:59')).toBe('05/01/2027')
    expect(courtDay('')).toBe('')
    expect(isoDayToBR('2026-12-22')).toBe('22/12/2026')
    expect(isoDayToBR(null)).toBe('')
  })
})

describe('texts from the courts', () => {
  it('takes them out of capitals', () => {
    expect(titleCase('EXECUÇÃO DE TÍTULO EXTRAJUDICIAL')).toBe('Execução de Título Extrajudicial')
    expect(titleCase('II VARA DO JEC')).toBe('II Vara do JEC')
    expect(titleCase('Já em minúsculas')).toBe('Já em minúsculas')
  })

  it('writes the court unit in full, with its state', () => {
    expect(courtUnitName('JUÍZO DA 2ª VARA CÍVEL DE CASCAVEL', 'TJPR')).toBe(
      '2ª Vara Cível de Cascavel/PR'
    )
    expect(courtUnitName('1ª Vara Federal de Curitiba/PR', 'JFPR')).toBe(
      '1ª Vara Federal de Curitiba/PR'
    )
    expect(courtUnitName('CAS17VJ01Cadastrar Lembrete', 'TJPR')).toBe('CAS17VJ01')
    expect(courtUnitName('3ª Turma', 'TRF4')).toBe('3ª Turma')
  })

  it('cleans progress and file names', () => {
    expect(cleanProgress('eproc (TJSC) 5001-1: Lendo os autos')).toBe('Lendo os autos')
    expect(cleanProgress('eproc 2º grau (TJPR): Abrindo a lista')).toBe('Abrindo a lista')
    expect(templateName('modelos/03-peticao-busca-endereco.md')).toBe('Petição busca endereço')
    expect(fileExtension('Peça.v2.PDF')).toBe('pdf')
  })
})
