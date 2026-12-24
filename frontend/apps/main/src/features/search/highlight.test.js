import { describe, it, expect } from 'vitest'
import { matchPreview, splitHighlight } from './highlight'

describe('splitHighlight', () => {
  it('marks every case-insensitive match', () => {
    expect(splitHighlight('Refund the refund', 'REFUND')).toEqual([
      { text: 'Refund', match: true },
      { text: ' the ', match: false },
      { text: 'refund', match: true }
    ])
  })

  it('returns the whole text unmarked when the term is blank or absent', () => {
    expect(splitHighlight('hello', '  ')).toEqual([{ text: 'hello', match: false }])
    expect(splitHighlight('hello', 'xyz')).toEqual([{ text: 'hello', match: false }])
    expect(splitHighlight('', 'a')).toEqual([])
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
  it('handles a missing text or match', () => {
    expect(matchPreview(null, 'x')).toBe('')
    expect(matchPreview('sem o termo', 'nada')).toBe('sem o termo')
  })
})
