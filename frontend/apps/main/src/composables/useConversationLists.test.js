// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { permissions } from '@main/constants/permissions'

const { granted, push, route } = vi.hoisted(() => ({
  granted: new Set(),
  push: vi.fn(),
  route: { path: '/inboxes/all', name: 'inbox' }
}))
const conversationStore = vi.hoisted(() => ({
  conversations: { listType: 'all', teamID: 0, viewID: 0 },
  showList: vi.fn(),
  setListInbox: vi.fn()
}))
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
vi.mock('@shared-ui/composables', () => ({ useIsMobile: () => ({ value: false }) }))
vi.mock('@main/stores/conversation', () => ({ useConversationStore: () => conversationStore }))
vi.mock('@main/stores/user', () => ({
  useUserStore: () => ({ can: (permission) => granted.has(permission), teams: [{ id: 4, name: 'Cível' }] })
}))
vi.mock('@main/stores/view', () => ({ useViewStore: () => ({ views: [{ id: 5, name: 'Urgentes', filters: [] }] }) }))
vi.mock('@main/stores/sharedView', () => ({
  useSharedViewStore: () => ({ sharedViewList: [{ id: 6, name: 'Do escritório' }] })
}))

const { useConversationLists } = await import('./useConversationLists')
const names = (lists) => lists.value.map(({ name }) => name)

describe('useConversationLists', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    granted.clear()
    Object.assign(route, { path: '/inboxes/all', name: 'inbox' })
    conversationStore.conversations = { listType: 'all', teamID: 0, viewID: 0 }
  })

  it('offers what the agent may read', () => {
    granted.add(permissions.CONVERSATIONS_READ_ASSIGNED)
    expect(names(useConversationLists().lists)).toEqual(['conversation.myInbox', 'Urgentes', 'Do escritório'])
    granted.add(permissions.CONVERSATIONS_READ_TEAM_INBOX)
    expect(names(useConversationLists().lists)).toContain('Cível')
  })

  it('knows which one is on screen', () => {
    expect(useConversationLists().shown.value).toBeNull()
    conversationStore.conversations = { listType: 'view', teamID: 0, viewID: 5 }
    const { shown } = useConversationLists()
    expect(shown.value.name).toBe('Urgentes')
    expect(shown.value.view.id).toBe(5)
  })

  it('opens one from any page, and leaves the open conversation alone on a computer', () => {
    const { lists, openList } = useConversationLists()
    openList(lists.value[0])
    expect(conversationStore.showList).toHaveBeenCalledWith(lists.value[0])
    expect(push).not.toHaveBeenCalled()

    Object.assign(route, { path: '/admin/general', name: 'general' })
    openList(null)
    expect(conversationStore.setListInbox).toHaveBeenCalledWith(null)
    expect(push).toHaveBeenCalledWith({ name: 'inbox', params: { type: 'all' } })
  })
})
