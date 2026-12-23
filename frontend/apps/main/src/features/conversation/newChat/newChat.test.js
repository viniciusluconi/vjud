import { describe, expect, it } from 'vitest'
import { contactName, groupByInitial, parseTypedNumber } from './newChat.js'

describe('parseTypedNumber', () => {
  it('reads a national number in the default country, however it is written', () => {
    for (const text of ['41988887777', '(41) 98888-7777', '041 98888 7777', '5541988887777', '+55 41 98888-7777', '005541988887777']) {
      expect(parseTypedNumber(text, 'BR')).toEqual({ country: 'BR', number: '+5541988887777' })
    }
    expect(parseTypedNumber('41 8888-7777', 'BR').number).toBe('+554188887777')
    // An area code equal to the country code is not the country code.
    expect(parseTypedNumber('55 98888-7777', 'BR').number).toBe('+5555988887777')
  })

  it('finds the country of an international number', () => {
    expect(parseTypedNumber('+351 912 345 678', 'BR')).toEqual({ country: 'PT', number: '+351912345678' })
    expect(parseTypedNumber('+1 202 555 0100', 'CA').country).toBe('CA')
  })

  it('is null for names, parts of a number and nonsense', () => {
    for (const text of ['', 'Maria', '98888-7777', '4198', '41 9888a', '+999999999999', '41+988887777', '4198888777766665555']) {
      expect(parseTypedNumber(text, 'BR')).toBeNull()
    }
  })
})

describe('groupByInitial', () => {
  it('lists letters in order, accents aside, and numbers last', () => {
    const names = ['+55 41 8888 7777', 'ana', 'Ângela', 'Bruno', 'Álvaro']
    const groups = groupByInitial(names.map((first_name, id) => ({ id, first_name })))
    expect(groups.map(({ letter, items }) => [letter, items.map(contactName)])).toEqual([
      ['A', ['ana', 'Ângela', 'Álvaro']],
      ['B', ['Bruno']],
      ['#', ['+55 41 8888 7777']]
    ])
  })
})
