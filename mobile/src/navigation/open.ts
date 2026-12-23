import { router, type Href } from 'expo-router'

import { t } from '@/i18n'
import { useSession } from '@/session/store'
import { toast } from '@/ui/toast'
import { mayOpen, screens, tabNeeds } from './screens'

// The screens open, from the tabs to the one on top.
let stack: string[] = []

/** watchStack keeps which screens are open, for who opens another from outside of them. */
export const watchStack = {
  state: ({ data }: { data: { state?: { routes: { name: string }[] } } }) => {
    stack = data.state?.routes.map(({ name }) => name) ?? []
  }
}

/**
 * openFromAnywhere goes to a screen from a notification, a notice or a link, whatever is open. A tab is the base of
 * the app: what is over it leaves. `router.navigate` would open a second copy of all the tabs.
 */
export function openFromAnywhere(href: Href) {
  const path = typeof href === 'string' ? href : href.pathname
  const tab = Object.entries(tabNeeds).find(([name]) => path === `/${name}`)
  const isReviewing = stack.some((name) => screens[name]?.needs === 'viajud:file')
  if (tab) {
    if (!mayOpen(tab[1], useSession.getState().agent?.permissions)) {
      return toast.error(t('status.deniedPermission'))
    }
    // The review of an order to a court only closes by its own buttons: it may be sending, or saying what still has
    // to be checked.
    return isReviewing ? undefined : router.dismissTo(href)
  }
  // Over a form or a file, the iPhone would show it as one more sheet: it takes their place instead. What has
  // something to lose still asks first.
  const first = stack.findIndex((name) => screens[name]?.options?.presentation)
  if (first < 0 || isReviewing) return router.navigate(href)
  if (stack.length - first > 1) router.dismiss(stack.length - first - 1)
  router.replace(href)
}
