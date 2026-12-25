import { AppState } from 'react-native'

import { currentConnection } from '@/api/client'
import { watchPeople } from '@/api/people'
import { queryClient } from '@/api/queries'
import { clearFiles } from '@/features/arquivos/files'
import { watchThreads } from '@/features/atendimento/assistente/threads'
import { watchConversations } from '@/features/atendimento/lista/live'
import { watchPush } from '@/features/avisos/push'
import { setAppBadge, watchUnread } from '@/features/avisos/unread'
import { watchJuno } from '@/features/juno/chat'
import { resetCourts } from '@/features/viajud/courts'
import { showUnanswered } from '@/features/viajud/filing/order'
import { watchViajud } from '@/features/viajud/live'
import { events } from '@/realtime/events'
import { useNetwork } from '@/realtime/network'
import { connect, disconnect, pause, resume, useConnection } from '@/realtime/socket'
import { onSignOut, refreshAgent } from './index'
import { watchLock } from './lock'
import { comeBack, watchPresence } from './presence'

// What runs only while someone is signed in.

/** startServices opens the live connection and what depends on it. It gives back how to stop everything. */
export function startServices() {
  connect(currentConnection())
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'background') pause()
    else if (state === 'active') {
      resume()
      comeBack()
      // The office may have changed what the person can do.
      void refreshAgent().catch(() => undefined)
    }
  })
  const network = useNetwork.subscribe(({ online }, before) => {
    if (online && !before.online) resume()
  })
  // The server also closes the connection of a session it has ended, from another phone or by the office.
  const connection = useConnection.subscribe(({ connecting }, before) => {
    if (connecting && !before.connecting) void refreshAgent().catch(() => undefined)
  })
  events.on('reconnected', comeBack)
  // An order to a court the app was closed in the middle of.
  void showUnanswered()
  const stops = [
    watchPeople(),
    watchPresence(),
    watchUnread(),
    watchConversations(),
    watchThreads(),
    watchJuno(),
    watchViajud(),
    watchLock(),
    // After the lock, which decides first when the app comes back.
    watchPush()
  ]
  return () => {
    app.remove()
    network()
    connection()
    events.off('reconnected', comeBack)
    stops.forEach((stop) => stop())
    disconnect()
  }
}

// The server closes the connection of who leaves, which would be taken for a session it has ended.
onSignOut(disconnect, 'before')
// Nothing of one person stays for the next one.
onSignOut(() => {
  queryClient.clear()
  resetCourts()
  void setAppBadge(0)
  clearFiles()
})
