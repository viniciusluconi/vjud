import { computed, reactive, ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import api from '@main/api'

const PAGE_SIZE = 60
const SEARCH_DEBOUNCE_MS = 300

/**
 * The files or links of every conversation, by tab, search, sender and order. Each combination
 * keeps what it has loaded, so going back to a tab shows it at once.
 */
export function useSharedFileList () {
  const kind = ref('media')
  const term = ref('')
  const searched = ref('')
  const sentBy = ref('')
  const sort = ref('newest')
  const lists = reactive({})

  // Links have no size to sort by.
  const params = computed(() => ({
    kind: kind.value,
    q: searched.value || undefined,
    sent_by: sentBy.value || undefined,
    sort: kind.value === 'links' && sort.value === 'largest' ? 'newest' : sort.value,
    page_size: PAGE_SIZE
  }))
  const key = computed(() => JSON.stringify(params.value))
  const list = computed(() => lists[key.value] || null)

  async function loadMore () {
    const at = key.value
    const query = params.value
    lists[at] ||= { items: [], cursor: '', hasMore: true, loading: false, failed: false }
    const current = lists[at]
    if (current.loading || !current.hasMore) return
    current.loading = true
    current.failed = false
    try {
      const { data } = await api.getSharedFiles({ ...query, cursor: current.cursor || undefined })
      const page = data.data
      current.items.push(...(page.results || []))
      current.cursor = page.next_cursor || ''
      current.hasMore = !!page.has_more
    } catch {
      current.failed = true
    } finally {
      current.loading = false
    }
  }

  const search = useDebounceFn(() => {
    searched.value = term.value.trim()
  }, SEARCH_DEBOUNCE_MS)
  watch(term, (value) => {
    // Clearing the search does not wait.
    if (value.trim()) search()
    else searched.value = ''
  })
  watch(
    key,
    () => {
      if (!list.value) loadMore()
    },
    { immediate: true }
  )

  const items = computed(() => list.value?.items || [])
  const loading = computed(() => !list.value || list.value.loading)
  const failed = computed(() => !!list.value?.failed)
  const hasMore = computed(() => !!list.value?.hasMore)

  return { kind, term, searched, sentBy, sort, items, loading, failed, hasMore, loadMore }
}
