import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAccountCircle from '~icons/material-symbols/account-circle-outline-rounded'
import IconChat from '~icons/material-symbols/chat-outline-rounded'
import IconContacts from '~icons/material-symbols/contacts-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import { navIconMap } from '@main/constants/navIcons'
import { adminNavItems, reportsNavItems, viajudNavItems } from '@main/constants/navigation'
import { permissions } from '@main/constants/permissions'
import { useConversationLists } from '@main/composables/useConversationLists'
import { SECTIONS } from '../sections'

const LIST_HINTS = {
  standard: ['globals.terms.conversation', 2],
  team: ['globals.terms.teamInbox'],
  view: ['globals.terms.view'],
  sharedView: ['globals.terms.sharedView']
}

export function useNavigationCommands() {
  const router = useRouter()
  const { t } = useI18n()
  const { lists, openList } = useConversationLists()

  const goTo = (route) => () => router.push(route)

  const navItemLabel = (item) => t(item.titleKey, item.isTitleKeyPlural ? 2 : 1)

  const adminCommands = () =>
    adminNavItems.flatMap((group) =>
      group.children.map((item) => ({
        id: `goto.admin.${item.href}`,
        label: navItemLabel(item),
        hint: navItemLabel(group),
        keywords: [navItemLabel(group), t('globals.terms.admin')],
        section: SECTIONS.GOTO,
        icon: navIconMap[item.icon],
        permission: item.permission,
        run: goTo(item.href)
      }))
    )

  const reportCommands = () =>
    reportsNavItems.map((item) => ({
      id: `goto.reports.${item.href}`,
      label: navItemLabel(item),
      hint: t('globals.terms.report', 2),
      keywords: [t('globals.terms.report', 2)],
      section: SECTIONS.GOTO,
      icon: navIconMap[item.icon],
      permission: item.permission,
      run: goTo(item.href)
    }))

  const viajudCommands = () =>
    viajudNavItems.map((item) => ({
      id: `goto.viajud.${item.href}`,
      label: navItemLabel(item),
      hint: t('viajud.title'),
      keywords: [t('viajud.title')],
      section: SECTIONS.GOTO,
      icon: navIconMap[item.icon],
      permission: item.permission,
      run: goTo(item.href)
    }))

  return computed(() => [
    {
      id: 'goto.conversations',
      label: t('globals.terms.conversation', 2),
      keywords: [t('globals.terms.inbox', 2), t('globals.messages.all')],
      section: SECTIONS.GOTO,
      icon: IconChat,
      run: () => openList(null)
    },
    ...lists.value.map((list) => ({
      id: `goto.list.${list.key}`,
      label: list.name,
      hint: t(...LIST_HINTS[list.kind]),
      keywords: [t(...LIST_HINTS[list.kind]), t('globals.terms.conversation', 2)],
      section: SECTIONS.GOTO,
      icon: list.icon,
      run: () => openList(list)
    })),
    {
      id: 'goto.search',
      label: t('conversation.search'),
      section: SECTIONS.GOTO,
      icon: IconSearch,
      run: goTo({ name: 'search' })
    },
    {
      id: 'goto.contacts',
      label: t('contact.allContacts'),
      keywords: [t('globals.terms.contact', 2)],
      section: SECTIONS.GOTO,
      icon: IconContacts,
      permission: permissions.CONTACTS_READ_ALL,
      run: goTo({ name: 'contacts' })
    },
    ...viajudCommands(),
    ...reportCommands(),
    ...adminCommands(),
    {
      id: 'goto.profile',
      label: t('globals.terms.profile'),
      hint: t('globals.terms.account'),
      keywords: [t('globals.terms.account')],
      section: SECTIONS.GOTO,
      icon: IconAccountCircle,
      run: goTo({ name: 'profile' })
    }
  ])
}
