// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { usePagedSearch } from './usePagedSearch'

const page = (results, next_cursor = '') => ({ data: { data: { results, has_more: next_cursor !== '', next_cursor } } })

let scope
let term
let fetchPage
let search

beforeEach(() => {
  vi.useFakeTimers()
  term = ref('')
  fetchPage = vi.fn()
  scope = effectScope()
  search = scope.run(() => usePagedSearch(term, fetchPage, { minLength: 3 }))
})
afterEach(() => {
  scope.stop()
  vi.useRealTimers()
})

const type = async (value, ms = 300) => {
  term.value = value
  await nextTick()
  await vi.advanceTimersByTimeAsync(ms)
}

describe('usePagedSearch', () => {
  it('waits for a pause and for enough letters', async () => {
    fetchPage.mockResolvedValue(page(['a']))
    await type('an')
    expect(search.loading.value).toBe(false)
    await type('ana', 100)
    expect(search.loading.value).toBe(true)
    await type('ana l')
    expect(fetchPage).toHaveBeenCalledTimes(1)
    expect(fetchPage).toHaveBeenCalledWith({ query: 'ana l' })
    expect(search.results.value).toEqual(['a'])
    expect(search.searchedTerm.value).toBe('ana l')
    expect(search.loading.value).toBe(false)
  })

  it('keeps the previous results until the new ones come, and drops an answer that comes late', async () => {
    fetchPage.mockResolvedValueOnce(page(['first']))
    await type('ana')
    let answerLate
    fetchPage.mockReturnValueOnce(new Promise((resolve) => { answerLate = resolve }))
    await type('anab')
    expect(search.results.value).toEqual(['first'])
    expect(search.searchedTerm.value).toBe('ana')
    fetchPage.mockResolvedValueOnce(page(['last']))
    await type('anabela')
    answerLate(page(['late']))
    await vi.advanceTimersByTimeAsync(0)
    expect(search.results.value).toEqual(['last'])
  })

  it('brings the next page after the first', async () => {
    fetchPage.mockResolvedValueOnce(page(['a', 'b'], 'after-b')).mockResolvedValueOnce(page(['c']))
    await type('ana')
    await search.loadMore()
    expect(fetchPage).toHaveBeenLastCalledWith({ query: 'ana', cursor: 'after-b' })
    expect(search.results.value).toEqual(['a', 'b', 'c'])
    await search.loadMore()
    expect(fetchPage).toHaveBeenCalledTimes(2)
  })

  it('tells that it failed and tries again', async () => {
    fetchPage.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(['a']))
    await type('ana')
    expect(search.failed.value).toBe(true)
    expect(search.loading.value).toBe(false)
    await search.search()
    expect(search.failed.value).toBe(false)
    expect(search.results.value).toEqual(['a'])
  })

  it('empties at once when the field does', async () => {
    fetchPage.mockResolvedValue(page(['a'], 'more'))
    await type('ana')
    await type('', 0)
    expect(search.results.value).toEqual([])
    expect(search.hasMore.value).toBe(false)
    expect(search.searchedTerm.value).toBe('')
  })
})
