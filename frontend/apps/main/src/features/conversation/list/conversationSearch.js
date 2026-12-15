// Case- and accent-insensitive text, so "joao" finds "João".
export const normalizeSearchText = (value) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

// Whether a loaded conversation matches what was typed in the list's search box:
// the contact's name or email, the subject, the last message or the reference number.
export function conversationMatchesSearch (conversation, term) {
  const query = normalizeSearchText(term)
  if (!query) return true
  const contact = conversation?.contact || {}
  const fields = [
    [contact.first_name, contact.last_name].filter(Boolean).join(' '),
    contact.email,
    conversation?.subject,
    conversation?.last_message,
    conversation?.reference_number
  ]
  return fields.some((field) => normalizeSearchText(field).includes(query))
}
