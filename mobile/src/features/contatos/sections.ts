import { foldText } from '@web/viajud/text'
import { byMonth, type Month } from '../atendimento/detalhes/sharedMedia'
import type { ContactListItem, ContactOrder } from './queries'

/** Where the iPhone puts who does not begin with a letter. */
const OTHERS = '#'

/**
 * sectionsOf splits the contacts by what they are in order of, as the iPhone does with its own: the month in which
 * they were created, or the first letter of the e-mail.
 */
export function sectionsOf(
  contacts: ContactListItem[],
  field: ContactOrder['field'],
  now?: Date
): Month<ContactListItem>[] {
  if (field === 'users.created_at') return byMonth(contacts, now)
  const sections = new Map<string, ContactListItem[]>()
  for (const contact of contacts) {
    const first = foldText(contact.email?.charAt(0)).toUpperCase()
    const letter = /^[A-Z]$/.test(first) ? first : OTHERS
    sections.set(letter, [...(sections.get(letter) ?? []), contact])
  }
  return [...sections].map(([title, data]) => ({ title, data }))
}
