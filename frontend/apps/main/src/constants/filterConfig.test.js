import { expect, it } from 'vitest'
import en from '../../../../../i18n/en-US.json'
import pt from '../../../../../i18n/pt-BR.json'
import { FIELD_TYPE, OPERATOR, operatorLabel } from './filterConfig.js'

// The browser tests read the operators in English.
it('has a name for every operator in both languages', () => {
  for (const operator of Object.values(OPERATOR)) {
    expect(operatorLabel(operator, (key) => en[key]), operator).toBe(operator)
    expect(operatorLabel(operator, (key) => pt[key]), operator).toMatch(/^[a-zéãáç ]+$/)
  }
})

it('says that one of several values is enough', () => {
  const label = (operator) => operatorLabel(operator, (key) => pt[key], FIELD_TYPE.MULTI_SELECT)
  expect(label(OPERATOR.CONTAINS)).toBe('contém qualquer um de')
  expect(label(OPERATOR.EQUALS)).toBe('é igual a')
  expect(operatorLabel('of a newer server', (key) => pt[key])).toBe('of a newer server')
})

it('compares a day by before and after', () => {
  const label = (operator) => operatorLabel(operator, (key) => pt[key], FIELD_TYPE.DATE)
  expect(label(OPERATOR.GREATER_THAN)).toBe('depois de')
  expect(label(OPERATOR.LESS_THAN)).toBe('antes de')
  expect(label(OPERATOR.EQUALS)).toBe('é igual a')
})
