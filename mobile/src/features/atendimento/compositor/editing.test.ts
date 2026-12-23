import { findTrigger, insert, toggleList, toggleMark, type Selection } from './editing'
import { mentionToken } from './text'

/** The text with the selection between bars: "Olá |Ana|". */
const parse = (text: string): [string, Selection] => {
  const start = text.indexOf('|')
  const end = text.indexOf('|', start + 1) - 1
  return [text.replace(/\|/g, ''), { start, end: end < 0 ? start : end }]
}
const show = ({ text, selection: { start, end } }: { text: string; selection: Selection }) =>
  start === end
    ? `${text.slice(0, start)}|${text.slice(start)}`
    : `${text.slice(0, start)}|${text.slice(start, end)}|${text.slice(end)}`

describe('marks', () => {
  test('bold goes close to the text, and out again', () => {
    expect(show(toggleMark(...parse('Vence |amanhã |cedo'), '*'))).toBe('Vence |*amanhã* |cedo')
    expect(show(toggleMark(...parse('Vence |*amanhã*| cedo'), '*'))).toBe('Vence |amanhã| cedo')
    expect(show(toggleMark(...parse('Vence *|amanhã|* cedo'), '*'))).toBe('Vence |amanhã| cedo')
  })

  test('with nothing selected, what comes next is written inside the mark', () => {
    expect(show(toggleMark(...parse('Vence |'), '_'))).toBe('Vence _|_')
    expect(show(toggleMark(...parse('Vence _|_'), '_'))).toBe('Vence |')
  })

  test('each line gets its own mark', () => {
    expect(toggleMark(...parse('|um\n\ndois|'), '~').text).toBe('~um~\n\n~dois~')
  })
})

describe('lists', () => {
  test('the lines touched by the selection become a list, change kind and go back', () => {
    const bullets = toggleList(...parse('Traga:\nR|G\nC|PF\nObrigada'), false)
    expect(show(bullets)).toBe('Traga:\n- RG\n- CPF|\nObrigada')
    expect(toggleList(...parse('Traga:\n|- RG\n- CPF|'), true).text).toBe('Traga:\n1. RG\n2. CPF')
    expect(toggleList(...parse('|1. RG\n2. CPF|'), true).text).toBe('RG\nCPF')
  })
})

describe('what opens a list over the field', () => {
  const find = (
    marked: string,
    note = false,
    tokens = [mentionToken({ id: 1, type: 'agent' }, 'Ana Lima')]
  ) => {
    const [text, selection] = parse(marked)
    return findTrigger(text, selection, { note, tokens })
  }

  test('a slash at the start of a word, until the space', () => {
    expect(find('/|')).toEqual({ kind: '/', query: '', start: 0, end: 1 })
    expect(find('Olá\n/bol| e mais')).toEqual({ kind: '/', query: 'bol', start: 4, end: 8 })
    expect(find('/boleto |')).toBeNull()
    expect(find('e/ou|')).toBeNull()
    expect(find('|/bol|')).toBeNull()
  })

  test('people and conversations, only in a note', () => {
    expect(find('Veja @rafael mo|', true)).toMatchObject({ kind: '@', query: 'rafael mo' })
    expect(find('Veja #10|', true)).toMatchObject({ kind: '#', query: '10', start: 5 })
    expect(find('Veja @rafael|')).toBeNull()
    expect(find('ana@exemplo|', true)).toBeNull()
  })

  test('who was already named is not looked for again', () => {
    expect(find('@Ana Lima pode ver|', true)).toBeNull()
  })

  test('a conversation is looked for after somebody was named, or after any "@"', () => {
    expect(find('@Ana Lima veja a #106|', true)).toMatchObject({ kind: '#', query: '106' })
    expect(find('Audiência @ 10h, ver #106|', true)).toMatchObject({ kind: '#', query: '106' })
  })
})

test('a piece takes the place of what is selected', () => {
  expect(show(insert(...parse('Oi |Ana|!'), '😊'))).toBe('Oi 😊|!')
})
