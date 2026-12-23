import { Linking } from 'react-native'

import { currentConnection } from '@/api/client'
import { t } from '@/i18n'
import { toast } from '@/ui/toast'
import { openFromAnywhere } from './open'
import { routeOfWebPath } from './routes'

/**
 * openLink opens an address written by someone: a page that the app also has opens here, and anything else in
 * the iPhone's own apps. A path belongs to the server.
 */
export async function openLink(address: string) {
  const { server } = currentConnection()
  const path = address.startsWith(`${server}/`) ? address.slice(server.length) : address
  const route = path.startsWith('/') ? routeOfWebPath(path) : null
  if (route) return openFromAnywhere(route)
  try {
    await Linking.openURL(path.startsWith('/') ? `${server}${path}` : address)
  } catch {
    toast.error(t('app.link.failed'))
  }
}
