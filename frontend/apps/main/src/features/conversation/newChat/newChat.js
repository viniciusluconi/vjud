// Plain helpers of the WhatsApp-style "new conversation" panel.
import { countryCallingOptions } from '@shared-ui/constants/countries.js'

const MIN_NATIONAL_DIGITS = 8
const MAX_PHONE_DIGITS = 15

const callingCodeOf = (country) =>
  (countryCallingOptions.find((c) => c.value === country)?.calling_code || '').replace(/\D/g, '')

// Reads what was typed in the search box as a phone number: { country, number }, the number
// international, or null when it is not a whole number. Without "+" it belongs to defaultCountry,
// unless it already starts with that country's code.
export function parseTypedNumber (text, defaultCountry) {
  const raw = String(text ?? '').trim()
  if (!raw || /[^\d\s()+.-]/.test(raw) || raw.lastIndexOf('+') > 0) return null
  let digits = raw.replace(/\D/g, '')
  const international = raw.startsWith('+') || digits.startsWith('00')
  if (digits.startsWith('00')) digits = digits.slice(2)

  if (!international) {
    const code = callingCodeOf(defaultCountry)
    if (!code) return null
    // "5541988887777": nobody dials a national number this long.
    if (digits.startsWith(code) && digits.length > 11) digits = digits.slice(code.length)
    digits = digits.replace(/^0+/, '')
    // A Brazilian number without its area code reaches no one.
    if (digits.length < (code === '55' ? 10 : MIN_NATIONAL_DIGITS)) return null
    if (code.length + digits.length > MAX_PHONE_DIGITS) return null
    return { country: defaultCountry, number: `+${code}${digits}` }
  }

  if (digits.length > MAX_PHONE_DIGITS) return null
  const matches = countryCallingOptions
    .map((c) => ({ country: c.value, code: (c.calling_code || '').replace(/\D/g, '') }))
    .filter(({ code }) => code && digits.startsWith(code))
    .sort((a, b) => b.code.length - a.code.length)
  if (!matches.length) return null
  // Countries sharing a code (+1) are told apart by nothing here; the agent's own goes first.
  const best = matches.filter(({ code }) => code === matches[0].code)
  const { country, code } = best.find((m) => m.country === defaultCountry) || best[0]
  if (digits.length - code.length < MIN_NATIONAL_DIGITS - 1) return null
  return { country, number: `+${digits}` }
}

export const contactName = (contact) =>
  [contact?.first_name, contact?.last_name].filter(Boolean).join(' ').trim()

// Contacts under their initial, as WhatsApp lists them. Names that start with a number or a
// symbol go last, under "#". The server's order is kept inside each group.
export function groupByInitial (contacts) {
  const groups = new Map()
  for (const contact of contacts) {
    const first = contactName(contact)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .charAt(0)
      .toUpperCase()
    const letter = /\p{L}/u.test(first) ? first : '#'
    if (!groups.has(letter)) groups.set(letter, [])
    groups.get(letter).push(contact)
  }
  return [...groups]
    .map(([letter, items]) => ({ letter, items }))
    .sort((a, b) => (a.letter === '#') - (b.letter === '#') || a.letter.localeCompare(b.letter))
}
