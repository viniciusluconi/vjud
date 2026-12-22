import { useQuery } from '@tanstack/react-query'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { t } from '@/i18n'
import { Header } from '@/ui/Header'
import { Screen } from '@/ui/Screen'
import { Loading } from '@/ui/Spinner'
import { Centered, ErrorState } from '@/ui/states'
import { toast } from '@/ui/toast'
import { saveContact } from './contact'
import { ContactForm } from './ContactForm'
import { tellFailure } from './failure'
import { contactKeys, contactQuery } from './queries'

/** EditContactScreen changes a contact, from their page or from a conversation. */
export function EditContactScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const [openedAt] = useState(Date.now)
  const query = useQuery({ ...contactQuery(id), refetchOnMount: 'always' })
  // Every field is written back, so the form only opens over what is in the server now.
  const contact = query.dataUpdatedAt >= openedAt ? query.data : undefined
  return (
    <Screen header={<Header sheet title={t('contact.editContact')} leave="close" />}>
      {contact ? (
        <ContactForm
          stored={contact}
          submitLabel={t('globals.messages.save')}
          onSubmit={async (record, leave) => {
            try {
              await saveContact(contact, record)
              toast.success(t('globals.messages.savedSuccessfully'))
              leave()
              router.back()
            } catch (error) {
              tellFailure(error, contactKeys.one(id))
            }
          }}
        />
      ) : query.isError ? (
        <Centered>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}
