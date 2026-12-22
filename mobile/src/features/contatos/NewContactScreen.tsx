import { router } from 'expo-router'

import { isUncertain } from '@/api/errors'
import { t } from '@/i18n'
import { routes } from '@/navigation/routes'
import { can } from '@/session/store'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { toast } from '@/ui/toast'
import { createContact, type ContactRecord } from './contact'
import { ContactForm } from './ContactForm'
import { tellFailure } from './failure'
import { contactKeys } from './queries'

/** NewContactScreen creates a contact and opens their page. */
export function NewContactScreen() {
  const create = async (record: ContactRecord, leave: () => void) => {
    try {
      const { id } = await createContact(record)
      toast.success(t('globals.messages.savedSuccessfully'))
      leave()
      if (can('contacts:read')) router.replace(routes.contact(id))
      else router.back()
    } catch (error) {
      tellFailure(error, contactKeys.lists)
      // Sending it again could leave the same person twice in the list.
      if (isUncertain(error)) toast.warning(t('app.contact.createUncertain'))
    }
  }
  return (
    <Screen header={<Header sheet title={t('contact.new')} leave="close" />}>
      <ContactForm submitLabel={t('globals.messages.create')} onSubmit={create} />
    </Screen>
  )
}
