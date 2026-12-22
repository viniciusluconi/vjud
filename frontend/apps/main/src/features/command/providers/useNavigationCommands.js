import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import IconAccountCircle from '~icons/material-symbols/account-circle-outline-rounded'
import IconAlternateEmail from '~icons/material-symbols/alternate-email-outline-rounded'
import IconContacts from '~icons/material-symbols/contacts-outline-rounded'
import IconGroup from '~icons/material-symbols/group-outline-rounded'
import IconInbox from '~icons/material-symbols/inbox-outline-rounded'
import IconLayers from '~icons/material-symbols/layers-outline-rounded'
import IconPersonRemove from '~icons/material-symbols/person-remove-outline-rounded'
import IconSearch from '~icons/material-symbols/search-outline-rounded'
import IconVisibility from '~icons/material-symbols/visibility-outline-rounded'
import { navIconMap } from '@main/constants/navIcons'
import { adminNavItems, reportsNavItems, viajudNavItems } from '@main/constants/navigation'
import { permissions } from '@main/constants/permissions'
import { useUserStore } from '@main/stores/user'
import { useViewStore } from '@main/stores/view'
import { useSharedViewStore } from '@main/stores/sharedView'
import { useInboxNavigation } from '@main/composables/useInboxNavigation'
import { SECTIONS } from '../sections'

const INBOX_TYPES = [
  { type: 'assigned', labelKey: 'conversation.myInbox', icon: IconInbox },
  { type: 'mentioned', labelKey: 'conversation.mentions', icon: IconAlternateEmail },
  { type: 'unassigned', labelKey: 'globals.terms.unassigned', icon: IconPersonRemove },
  { type: 'all', labelKey: 'globals.messages.all', icon: IconLayers }
]

export function useNavigationCommands() {
  const router = useRouter()
  const { t } = useI18n()
  const userStore = useUserStore()
  const viewStore = useViewStore()
  const sharedViewStore = useSharedViewStore()
  const { navigateToInbox, navigateToTeamInbox, navigateToViewInbox } = useInboxNavigation()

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
    ...INBOX_TYPES.map(({ type, labelKey, icon }) => ({
      id: `goto.inbox.${type}`,
      label: t(labelKey),
      hint: t('globals.terms.inbox', 2),
      keywords: [t('globals.terms.inbox', 2)],
      section: SECTIONS.GOTO,
      icon,
      run: () => navigateToInbox(type)
    })),
    ...userStore.teams.map((team) => ({
      id: `goto.team.${team.id}`,
      label: team.name,
      hint: t('globals.terms.teamInbox'),
      keywords: [t('globals.terms.teamInbox'), t('globals.terms.team')],
      section: SECTIONS.GOTO,
      icon: IconGroup,
      run: () => navigateToTeamInbox(team.id)
    })),
    ...viewStore.views.map((view) => ({
      id: `goto.view.${view.id}`,
      label: view.name,
      hint: t('globals.terms.view'),
      keywords: [t('globals.terms.view')],
      section: SECTIONS.GOTO,
      icon: IconVisibility,
      permission: permissions.VIEW_MANAGE,
      run: () => navigateToViewInbox(view.id)
    })),
    ...sharedViewStore.sharedViewList.map((view) => ({
      id: `goto.shared-view.${view.id}`,
      label: view.name,
      hint: t('globals.terms.sharedView'),
      keywords: [t('globals.terms.sharedView'), t('globals.terms.view')],
      section: SECTIONS.GOTO,
      icon: IconVisibility,
      run: () => navigateToViewInbox(view.id)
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
