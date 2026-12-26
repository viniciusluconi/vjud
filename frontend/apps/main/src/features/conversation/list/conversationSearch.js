import { phoneSearchTerms } from '@shared-ui/utils/phone.js'
import { foldText } from '@main/features/search/highlight'

// Case- and accent-insensitive text, so "joao" finds "João".
export const normalizeSearchText = (value) => foldText(String(value ?? '').normalize('NFC')).trim()

/**
 * Whether a loaded conversation matches what was typed in the list's search box: the contact's name, e-mail or phone, the
 * subject or the reference number. What was said in it is the server's to find.
 */
export function conversationMatchesSearch (conversation, term) {
  const query = normalizeSearchText(term)
  if (!query) return true
  const contact = conversation?.contact || {}
  const fields = [
    [contact.first_name, contact.last_name].filter(Boolean).join(' '),
    contact.email,
    conversation?.subject,
    conversation?.reference_number
  ]
  if (fields.some((field) => normalizeSearchText(field).includes(query))) return true
  const phone = String(contact.phone_number || '').replace(/\D/g, '')
  return phoneSearchTerms(term).some((digits) => phone.includes(digits))
}
