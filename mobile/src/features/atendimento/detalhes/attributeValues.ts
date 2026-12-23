import { api } from '@/api/client'
import { isUncertain } from '@/api/errors'
import { queryClient } from '@/api/queries'
import type { Conversation, CustomAttribute } from '@/api/types/atendimento'
import { t } from '@/i18n'
import { isoDayToBR } from '@/shared/viajud'
import { conversationQuery, patchConversation } from '../queries'

// The fields the office added, of a contact or of a conversation: how each kind is read, checked and saved.

export type AttributeValue = string | number | boolean | null
export type AttributeValues = Record<string, unknown>

/** linkOf is the address of a link attribute that can be opened. */
export function linkOf({ data_type: type }: CustomAttribute, value: unknown) {
  return type === 'link' && isUrl(value) && /^https?:/i.test(value) ? value : null
}

function isUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return Boolean(new URL(value))
  } catch {
    return false
  }
}

/** showValue writes a value as a person reads it. Empty when there is none. */
export function showValue({ data_type: type }: CustomAttribute, value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (type === 'date' && typeof value === 'string') return isoDayToBR(value)
  if (type === 'number') return String(value).replace('.', ',')
  return String(value)
}

/** readTyped turns what was typed into what is saved, or says what is wrong with it. */
export function readTyped(
  { data_type: type, regex, regex_hint: hint }: CustomAttribute,
  typed: string
): { value: AttributeValue } | { error: string } {
  const text = typed.trim()
  if (!text) return { error: t('globals.terms.required') }
  if (type === 'number') {
    const value = readNumber(text)
    return Number.isFinite(value) ? { value } : { error: t('validation.invalidValue') }
  }
  if (type === 'link') return isUrl(text) ? { value: text } : { error: t('validation.invalidUrl') }
  if (type === 'text' && regex && !follows(regex, text))
    return { error: hint || t('validation.invalidValue') }
  return { value: text }
}

const WITH_THOUSANDS = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/

/** readNumber reads a number as it is written in Brazil: "1.250" is one thousand two hundred and fifty. */
const readNumber = (text: string) =>
  Number((WITH_THOUSANDS.test(text) ? text.replaceAll('.', '') : text).replace(',', '.'))

/** The rule is written by the administrator. One that is not valid does not stop anyone, as in the web. */
function follows(regex: string, text: string) {
  try {
    return new RegExp(regex).test(text)
  } catch {
    return true
  }
}

/**
 * saveAttribute changes one field of the conversation or of its contact, and shows it at once. No value takes it
 * off. It goes back to what it was when the server refuses, and rejects with the error.
 */
export async function saveAttribute(
  uuid: string,
  { applies_to: owner, key }: CustomAttribute,
  value: AttributeValue
) {
  const path = `/api/v1/conversations/${uuid}`
  const known = queryClient.getQueryData(conversationQuery(uuid).queryKey)
  const before =
    (owner === 'contact' ? known?.contact.custom_attributes : known?.custom_attributes)?.[key] ??
    null
  const show = (values: AttributeValues) =>
    patchConversation(
      uuid,
      (owner === 'contact'
        ? { contact: { custom_attributes: values } }
        : { custom_attributes: values }) as Parameters<typeof patchConversation>[1]
    )

  show({ [key]: value })
  try {
    if (owner === 'contact') {
      // The server joins these to the others. A field left out would stay, so it is taken off with null.
      await api.put(`${path}/contacts/custom-attributes`, { [key]: value })
    } else {
      // Here it replaces them all, so they go along as they are in the server now.
      const { custom_attributes: others } = await api.get<Conversation>(path)
      await api.put(`${path}/custom-attributes`, { ...others, [key]: value })
    }
  } catch (error) {
    if (!isUncertain(error)) show({ [key]: before })
    throw error
  }
}
