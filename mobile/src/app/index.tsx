import { Redirect } from 'expo-router'

import { routes } from '@/navigation/routes'
import { useCan, useSession } from '@/session/store'

/** The app opens on Viajud's home, or on the conversations for who does not have the module. */
export default function Index() {
  const signedIn = useSession((state) => state.status === 'signedIn')
  const viajud = useCan('viajud:read')
  if (!signedIn) return <Redirect href={routes.signIn()} />
  return <Redirect href={viajud ? routes.home() : routes.conversations()} />
}
