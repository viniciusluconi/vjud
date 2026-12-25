import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query'

import { api } from '@/api/client'
import { queryClient } from '@/api/queries'
import type { LinkedReady, WhatsAppContact } from '@/api/types/atendimento'
import { isLinkedBlocked } from '@/shared/atendimento'
import { linkedQuery } from '../compositor/whatsapp'
import { useListChoice } from '../lista/lists'
import { inboxesQuery } from '../queries'

// An inbox whose number is also in a phone linked to it writes first as anybody does in WhatsApp, without a template.

export interface LinkedInbox {
  id: number
  name: string
  status: LinkedReady
}

/** The WhatsApp inboxes with a linked phone, one that sends or one that is stopped for now. */
export const linkedInboxesQuery = queryOptions({
  queryKey: ['caixas-com-aparelho'],
  queryFn: async (): Promise<LinkedInbox[]> => {
    const inboxes = await queryClient.fetchQuery(inboxesQuery)
    const found = await Promise.all(
      inboxes
        .filter(({ enabled, channel }) => enabled && channel === 'whatsapp')
        .map(async ({ id, name }) => {
          // Without an answer it is taken for one without a phone, which writes first with a template.
          const status = await queryClient.fetchQuery(linkedQuery(id)).catch(() => undefined)
          return status && (status.ready || isLinkedBlocked(status)) ? [{ id, name, status }] : []
        })
    )
    return found.flat()
  },
  staleTime: 30_000
})

/** inboxFor is where a message leaves from before another is chosen: the one the list shows, or one that sends. */
export function inboxFor(linked: LinkedInbox[]): LinkedInbox | undefined {
  const { inbox } = useListChoice.getState()
  return (
    linked.find(({ id }) => id === inbox) ?? linked.find(({ status }) => status.ready) ?? linked[0]
  )
}

// ---------------------------------------------------------------- who

const CONTACTS = '/api/v1/whatsapp/contacts'
const PAGE_SIZE = 60

interface ContactsPage {
  results: WhatsAppContact[]
  has_more: boolean
}

/** The contacts WhatsApp reaches, by name. Who may not list everyone only gets what they look for. */
export const whatsAppContactsQuery = (term: string) =>
  infiniteQueryOptions({
    queryKey: ['contatos-do-whatsapp', term],
    queryFn: ({ pageParam, signal }) =>
      api.get<ContactsPage>(CONTACTS, {
        query: { query: term, page: pageParam, page_size: PAGE_SIZE },
        signal
      }),
    initialPageParam: 1,
    getNextPageParam: ({ has_more: hasMore }, _, page) => (hasMore ? page + 1 : undefined),
    // The ones of the last search stay on the screen until the new ones arrive.
    placeholderData: keepPreviousData
  })

/** Who has a number. More than one contact may. */
export const contactsWithQuery = (number: string) =>
  queryOptions({
    queryKey: ['contatos-do-whatsapp', 'numero', number],
    queryFn: async ({ signal }) =>
      (
        await api.get<ContactsPage>(CONTACTS, {
          query: { query: number, page: 1, page_size: 5 },
          signal
        })
      ).results
  })
