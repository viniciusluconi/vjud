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
import { tellFailure } from '@/api/failure'
import { contactKeys, contactQuery } from './queries'

/** EditContactScreen changes a contact, from their page or from a conversation. */
export function EditContactScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id)
  const [openedAt] = useState(Date.now)
  const query = useQuery({ ...contactQuery(id), refetchOnMount: 'always' })
  // Every field is written back, so the form only opens over what is in the server now.
  const contact = query.dataUpdatedAt >= openedAt ? query.data : undefined
  const title = t('contact.editContact')
  if (contact) {
    return (
      <ContactForm
        title={title}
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
    )
  }
  return (
    <Screen header={<Header title={title} leave="close" />}>
      {query.isError ? (
        <Centered>
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </Centered>
      ) : (
        <Loading />
      )}
    </Screen>
  )
}
