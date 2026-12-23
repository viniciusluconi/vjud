import { router } from 'expo-router'
import { create } from 'zustand'

import { routes } from '@/navigation/routes'

/** A file kept by the server: a petition, a document of the case or an attachment. */
export interface ServerFile {
  /** The name the person sees, which the file keeps when it is shared. */
  name: string
  /** Its address in the server, or a full address when it is in other storage or on the phone. */
  path: string
}

/** What the viewer shows. It is not in the screen's address, where a link from outside could choose it. */
export const useOpenFile = create<{ file: ServerFile | null }>(() => ({ file: null }))

/** openFile shows a file of the server in the app's viewer, with zoom and sharing. */
export function openFile(file: ServerFile) {
  useOpenFile.setState({ file })
  router.navigate(routes.file())
}
