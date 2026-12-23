import { Redirect } from 'expo-router'

import { routes } from '@/navigation/routes'
import { useTabs } from '@/navigation/tabs'
import { useSession } from '@/session/store'

/** The app opens on the first tab the person sees: Viajud's home, for who has the module. */
export default function Index() {
  const signedIn = useSession((state) => state.status === 'signedIn')
  const first = useTabs().find((tab) => !tab.hidden)
  return <Redirect href={signedIn && first ? `/${first.name}` : routes.signIn()} />
}
