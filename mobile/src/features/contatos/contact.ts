import type { InfiniteData } from '@tanstack/react-query'

import { api } from '@/api/client'
import type { FormField, UploadFile } from '@/api/multipart'
import { queryClient } from '@/api/queries'
import type { ContactFull, Conversation, Page } from '@/api/types/atendimento'
import { shareFile } from '@/features/arquivos/files'
import { loadedRows } from '@/features/atendimento/lista/listData'
import { conversationKeys, patchConversation } from '@/features/atendimento/queries'
import { t } from '@/i18n'
import { fullName, isEmail } from '@/lib/text'
import { BASE, contactKeys, contactQuery, type ContactListItem } from './queries'

// A contact's record and what can be done to it. Each change is asked of the server once and then shown wherever
// the contact is. The functions reject with the error; who calls shows it.

/** What is written about a contact. What is not known is an empty text. */
export interface ContactRecord {
  first_name: string
  last_name: string
  email: string
  phone_number: string
  /** ISO code of the country the number belongs to. Without it the number is taken as international. */
  phone_number_country_code: string
  /** ISO code. */
  country: string
}

export const recordOf = (contact: ContactFull): ContactRecord => ({
  first_name: contact.first_name,
  last_name: contact.last_name,
  email: contact.email ?? '',
  phone_number: contact.phone_number ?? '',
  phone_number_country_code: contact.phone_number_country_code ?? '',
  country: contact.country ?? ''
})

// ---------------------------------------------------------------- what the form accepts

const NAME = { min: 2, max: 50 }
const PHONE_MAX = 20
// A national number, or one with its calling code: digits, spaces, brackets and dashes.
const PHONE = /^\+?[\d\s()-]*\d[\d\s()-]*$/

type RecordErrors = Partial<Record<keyof ContactRecord, string>>

/** checkRecord gives what is wrong in each field. `stored` is the contact as it is in the server. */
export function checkRecord(record: ContactRecord, stored?: ContactFull): RecordErrors {
  const name = record.first_name.trim()
  const email = record.email.trim()
  const phone = record.phone_number.trim()
  const errors: RecordErrors = {}
  if (!name) errors.first_name = t('globals.terms.required')
  else if (name.length < NAME.min || name.length > NAME.max)
    errors.first_name = t('validation.minmax', NAME)
  if (email && !isEmail(email)) errors.email = t('validation.invalidEmail')
  // The server keeps the old e-mail when it comes empty, and would say that it was saved.
  else if (!email && stored?.email) errors.email = t('app.contact.emailKept')
  else if (!email && !phone) errors.email = t('contact.emailOrPhoneRequired')
  if (phone.length > PHONE_MAX)
    errors.phone_number = t('globals.messages.maxLength', { max: PHONE_MAX })
  else if (phone && !PHONE.test(phone)) errors.phone_number = t('validation.invalidPhone')
  return errors
}

// ---------------------------------------------------------------- changes

/**
 * recordForm writes a contact for the server, which replaces the whole record: a field left out is erased, and
 * without the photo's address the photo is deleted.
 */
function recordForm(record: ContactRecord, photo: string | null): FormField[] {
  const phone = record.phone_number.trim()
  return [
    ['first_name', record.first_name.trim()],
    ['last_name', record.last_name.trim()],
    ['email', record.email.trim()],
    ['phone_number', phone],
    // A country without a number says nothing.
    ['phone_number_country_code', phone && record.phone_number_country_code],
    ['country', record.country],
    ['avatar_url', photo ?? '']
  ]
}

export async function createContact(record: ContactRecord) {
  const contact = await api.post<ContactFull>(BASE, undefined, { form: recordForm(record, null) })
  queryClient.setQueryData(contactQuery(contact.id).queryKey, contact)
  void queryClient.invalidateQueries({ queryKey: contactKeys.lists })
  return contact
}

export async function saveContact(contact: ContactFull, record: ContactRecord) {
  const saved = await api.put<ContactFull>(`${BASE}/${contact.id}`, undefined, {
    form: recordForm(record, contact.avatar_url)
  })
  showContact(saved)
}

const PHOTO_TIMEOUT = 60_000

/** changePhoto puts a new photo on a contact, or takes it off with null. */
export async function changePhoto(id: number, file: UploadFile | null) {
  // The rest of the record goes along, so it has to be what is in the server now.
  const contact = await api.get<ContactFull>(`${BASE}/${id}`)
  const form = recordForm(recordOf(contact), file && contact.avatar_url)
  if (file) form.push(['files', file])
  const saved = await api.put<ContactFull>(`${BASE}/${id}`, undefined, {
    form,
    timeout: PHOTO_TIMEOUT
  })
  showContact(saved)
}

export async function setBlocked(id: number, blocked: boolean) {
  showContact(await api.put<ContactFull>(`${BASE}/${id}/block`, { enabled: !blocked }))
}

/** deleteContact deletes the contact with all their conversations. */
export async function deleteContact(id: number) {
  await api.delete(`${BASE}/${id}`)
  void queryClient.invalidateQueries({ queryKey: contactKeys.lists })
  void queryClient.invalidateQueries({ queryKey: conversationKeys.lists })
}

/** exportContact gives everything the server keeps about a contact, in the share sheet. */
export const exportContact = (contact: ContactFull) =>
  shareFile({
    name: `${t('app.contact.exportName', { name: fullName(contact) })}.json`,
    path: `${BASE}/${contact.id}/export`
  })

/** showContact puts a contact that has just changed wherever it is shown. */
function showContact(contact: ContactFull) {
  // The answer of a change comes without the contact's numbers in other channels.
  queryClient.setQueryData(contactQuery(contact.id).queryKey, (known) => ({ ...known, ...contact }))
  queryClient.setQueriesData<InfiniteData<Page<ContactListItem>>>(
    { queryKey: contactKeys.lists },
    (data) =>
      data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          results: page.results.map((row) => (row.id === contact.id ? { ...row, ...contact } : row))
        }))
      }
  )
  // An older server does not say whose the conversation of a row is, but what was read of an open one does.
  for (const { uuid, contact: known } of loadedRows())
    if (known.id === contact.id) patchConversation(uuid, { contact })
  const opened = queryClient.getQueriesData<Partial<Conversation>>({
    queryKey: conversationKeys.opened
  })
  for (const [, conversation] of opened) {
    if (conversation?.uuid && conversation.contact_id === contact.id)
      patchConversation(conversation.uuid, { contact })
  }
}
