import { expect, it } from 'vitest'
import en from '../../../../../i18n/en-US.json'
import pt from '../../../../../i18n/pt-BR.json'
import { OPERATOR, operatorLabel } from './filterConfig.js'

// The browser tests read the operators in English.
it('has a name for every operator in both languages', () => {
  for (const operator of Object.values(OPERATOR)) {
    expect(operatorLabel(operator, (key) => en[key], false), operator).toBe(operator)
    expect(operatorLabel(operator, (key) => pt[key], false), operator).toMatch(/^[a-zéãáç ]+$/)
  }
})

it('says that one of several values is enough', () => {
  expect(operatorLabel(OPERATOR.CONTAINS, (key) => pt[key])).toBe('contém qualquer um de')
  expect(operatorLabel(OPERATOR.EQUALS, (key) => pt[key])).toBe('é igual a')
  expect(operatorLabel('of a newer server', (key) => pt[key])).toBe('of a newer server')
})
