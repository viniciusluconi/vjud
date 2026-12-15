import { describe, expect, it, vi } from 'vitest'
import { closedSuggestionList, createSuggestionRenderer } from './suggestionRenderer'

vi.mock('@tiptap/vue-3', () => ({ VueRenderer: vi.fn() }))

describe('createSuggestionRenderer', () => {
  it('ignores key events before the suggestion list starts', () => {
    const renderer = createSuggestionRenderer({})

    expect(renderer.onKeyDown({ event: { key: 'Enter' } })).toBe(false)
  })
})

describe('closedSuggestionList', () => {
  it('marks only the Escape that closed an open list', () => {
    const renderer = createSuggestionRenderer({})
    renderer.onStart({ query: '' })
    const escape = { key: 'Escape' }
    const later = { key: 'Escape' }

    expect(renderer.onKeyDown({ event: escape })).toBe(true)
    // The list is closed now, so the next Escape is the composer's.
    expect(renderer.onKeyDown({ event: later })).toBe(false)
    expect(closedSuggestionList(escape)).toBe(true)
    expect(closedSuggestionList(later)).toBe(false)
  })
})
