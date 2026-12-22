import { router, type Href } from 'expo-router'

import { tabs } from './tabs'

/**
 * openFromAnywhere goes to a screen that may be under the ones that are open. A tab is the base of the app: what
 * is over it leaves. `router.navigate` would open a second copy of all the tabs.
 */
export function openFromAnywhere(href: Href) {
  const path = typeof href === 'string' ? href : href.pathname
  if (tabs.some(({ name }) => path === `/${name}`)) router.dismissTo(href)
  else router.navigate(href)
}
