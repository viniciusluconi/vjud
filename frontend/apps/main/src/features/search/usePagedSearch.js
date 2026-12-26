import { onScopeDispose, ref, shallowRef, watch } from 'vue'

const DEBOUNCE_MS = 300

/**
 * Asks the server as one types, a page at a time. The results of the previous term stay until the new ones come.
 *
 * @param {import('vue').Ref<string>} term what is typed, without the spaces around it
 * @param {(params: { query: string, cursor?: string }) => Promise<object>} fetchPage an API call that answers a page:
 *   results, has_more and next_cursor
 * @param {{ minLength?: number }} options a shorter term asks for nothing
 */
export function usePagedSearch (term, fetchPage, { minLength = 1 } = {}) {
  const results = shallowRef([])
  // The term the results answer, so the highlight does not run ahead of them.
  const searchedTerm = ref('')
  const hasMore = ref(false)
  const loading = ref(false)
  const loadingMore = ref(false)
  const failed = ref(false)

  let cursor = ''
  let timer = 0
  // Only the latest search may write its answer.
  let latest = 0

  const show = (page, previous) => {
    results.value = [...previous, ...(page.results || [])]
    cursor = page.next_cursor || ''
    hasMore.value = !!page.has_more
  }

  const clear = () => {
    latest++
    clearTimeout(timer)
    show({}, [])
    searchedTerm.value = ''
    loading.value = loadingMore.value = failed.value = false
  }

  const search = async () => {
    const query = term.value
    if (query.length < minLength) return clear()
    clearTimeout(timer)
    const id = ++latest
    loading.value = true
    loadingMore.value = failed.value = false
    try {
      const { data } = await fetchPage({ query })
      if (id !== latest) return
      show(data.data, [])
      searchedTerm.value = query
    } catch {
      if (id === latest) failed.value = true
    } finally {
      if (id === latest) loading.value = false
    }
  }

  const loadMore = async () => {
    if (!hasMore.value || loading.value || loadingMore.value || failed.value) return
    const id = latest
    loadingMore.value = true
    try {
      const { data } = await fetchPage({ query: searchedTerm.value, cursor })
      if (id === latest) show(data.data, results.value)
    } catch {
      // What is already shown stays; a new search starts over.
      if (id === latest) hasMore.value = false
    } finally {
      if (id === latest) loadingMore.value = false
    }
  }

  // Emptying the field clears the results at once; typing waits for a pause.
  watch(term, (query) => {
    if (query.length < minLength) return clear()
    latest++
    loading.value = true
    loadingMore.value = false
    clearTimeout(timer)
    timer = setTimeout(search, DEBOUNCE_MS)
  })
  onScopeDispose(clear)

  return { results, searchedTerm, hasMore, loading, loadingMore, failed, search, loadMore }
}
