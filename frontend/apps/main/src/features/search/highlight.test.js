import { describe, it, expect } from 'vitest'
import { foldText, matchPreview, splitHighlight } from './highlight'

describe('splitHighlight', () => {
  it('marks every case-insensitive match', () => {
    expect(splitHighlight('Refund the refund', 'REFUND')).toEqual([
      { text: 'Refund', match: true },
      { text: ' the ', match: false },
      { text: 'refund', match: true }
    ])
  })

  it('marks a match with other accents, as it is written', () => {
    expect(splitHighlight('Não recebi a intimação', 'nao')).toEqual([
      { text: 'Não', match: true },
      { text: ' recebi a intimação', match: false }
    ])
    expect(splitHighlight('a intimacao', 'INTIMAÇÃO')[1]).toEqual({ text: 'intimacao', match: true })
    // The accent as a letter of its own, as some systems write it.
    expect(splitHighlight('na\u0303o', 'nao')).toEqual([{ text: 'não', match: true }])
  })

  it('returns the whole text unmarked when the term is blank or absent', () => {
    expect(splitHighlight('hello', '  ')).toEqual([{ text: 'hello', match: false }])
    expect(splitHighlight('hello', 'xyz')).toEqual([{ text: 'hello', match: false }])
    expect(splitHighlight('', 'a')).toEqual([])
  })
})

describe('foldText', () => {
  it('keeps every letter in its place', () => {
    for (const text of ['Ação às 10h', 'İstanbul ﬁm', '😀 Não', '각 e 가', 'ẞ ß']) {
      expect(foldText(text)).toHaveLength(text.length)
    }
    expect(foldText('Ação às 10h')).toBe('acao as 10h')
  })
})

describe('matchPreview', () => {
  it('keeps a line whose match is near the start', () => {
    expect(matchPreview('foi teste\n  que te mandei', 'teste')).toBe('foi teste que te mandei')
  })
  it('starts close to a match further along, on a word', () => {
    const preview = matchPreview('Bom dia, segue o contrato que o senhor pediu para assinar', 'PEDIU')
    expect(preview).toBe('…contrato que o senhor pediu para assinar')
    expect(splitHighlight(preview, 'PEDIU').filter((part) => part.match)).toEqual([{ text: 'pediu', match: true }])
  })
  it('finds the match without its accents', () => {
    expect(matchPreview('Bom dia, segue o contrato da audiência de amanhã', 'audiencia')).toBe('…segue o contrato da audiência de amanhã')
  })
  it('handles a missing text or match', () => {
    expect(matchPreview(null, 'x')).toBe('')
    expect(matchPreview('sem o termo', 'nada')).toBe('sem o termo')
  })
})
