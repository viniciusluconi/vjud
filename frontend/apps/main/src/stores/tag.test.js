import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const getTags = vi.fn()
vi.mock('@/api', () => ({ default: { getTags } }))
vi.mock('@/composables/useEmitter', () => ({ useEmitter: () => ({ emit: vi.fn() }) }))

const { useTagStore } = await import('./tag')

const tag = (id, more = {}) => ({ id, name: `tag ${id}`, color: '', icon: '', ...more })
const answer = (rows) => Promise.resolve({ data: { data: rows } })

describe('the look of a tag', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    getTags.mockReset()
  })

  test('is found by name and by id', async () => {
    getTags.mockReturnValue(answer([tag(1, { name: 'urgent', color: '#ff8800', icon: 'gavel' })]))
    const store = useTagStore()
    await store.fetchTags()
    expect(getTags).toHaveBeenCalledTimes(1)
    expect(store.lookOfName('urgent')).toEqual({ color: '#ff8800', icon: 'gavel' })
    expect(store.lookOfID('1')).toEqual({ color: '#ff8800', icon: 'gavel' })
    expect(store.tagOptions[0]).toMatchObject({ label: 'urgent', value: '1', color: '#ff8800', icon: 'gavel' })
    expect(store.lookOfName('deleted')).toEqual({})
  })

  test('of a tag past the first page is known too, without offering it in the pickers', async () => {
    const all = Array.from({ length: 60 }, (_, i) => tag(i + 1, { color: '#112233' }))
    getTags.mockImplementation((params) => answer(params ? all.slice(0, 50) : all))
    const store = useTagStore()
    await store.fetchTags()
    await store.fetchTags()
    expect(getTags).toHaveBeenCalledTimes(2)
    expect(store.lookOfName('tag 60').color).toBe('#112233')
    expect(store.tagNames).toHaveLength(50)
  })

  test('changes as soon as the tag is saved', async () => {
    getTags.mockReturnValue(answer([tag(1)]))
    const store = useTagStore()
    await store.fetchTags()
    store.rememberTag(tag(1, { name: 'renamed', color: '#00aa00', icon: 'star' }))
    expect(store.lookOfName('renamed')).toEqual({ color: '#00aa00', icon: 'star' })
    expect(store.lookOfName('tag 1')).toEqual({})
  })
})
