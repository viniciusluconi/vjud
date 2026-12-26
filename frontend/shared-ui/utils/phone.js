import { countryCallingOptions } from '../constants/countries.js'
import { timezoneCountries } from '../constants/timezoneCountries.js'

export const PHONE_COUNTRY_CODE_SUFFIX = '_country_code'
export const DEFAULT_COUNTRY_CODE = 'US'

const VALID_COUNTRY_CODES = new Set(countryCallingOptions.map((c) => c.value))

export const countryCodeKey = (fieldKey) => `${fieldKey}${PHONE_COUNTRY_CODE_SUFFIX}`

export const defaultCountryCode = () => {
  return countryFromTimezone() || countryFromLanguage() || DEFAULT_COUNTRY_CODE
}

const countryFromTimezone = () => {
  let timezone
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return ''
  }
  const country = timezoneCountries[timezone]
  return country && VALID_COUNTRY_CODES.has(country) ? country : ''
}

const countryFromLanguage = () => {
  const locales =
    typeof navigator !== 'undefined' ? [navigator.language, ...(navigator.languages || [])] : []
  for (const locale of locales) {
    if (!locale) continue
    let region
    try {
      region = new Intl.Locale(locale).region
    } catch {
      region = locale.split('-')[1]
    }
    region = region?.toUpperCase()
    if (region && VALID_COUNTRY_CODES.has(region)) return region
  }
  return ''
}

const CALLING_CODES = [...new Set(countryCallingOptions.map((c) => (c.calling_code || '').replace(/\D/g, '')))]
  .filter(Boolean)
  .sort((a, b) => b.length - a.length)

/**
 * What to look for among stored phone numbers when a phone is typed in a search: its digits and, as many numbers are
 * stored without it, what follows the calling code. Nothing for what is not a phone.
 */
export const phoneSearchTerms = (term) => {
  const raw = String(term ?? '').trim()
  if (!/^\+?[\d\s().-]+$/.test(raw)) return []
  const digits = raw.replace(/\D/g, '')
  const callingCode =
    raw.startsWith('+') || digits.length > 11 ? CALLING_CODES.find((code) => digits.startsWith(code)) : ''
  return [...new Set([digits, digits.slice((callingCode || '').length)])].filter((part) => part.length >= 3)
}

// Groups a Brazilian national number as WhatsApp does: area code, then 5+4 digits for mobiles and 4+4 for landlines.
const groupBrazil = (national) => {
  if (national.length === 11) return `${national.slice(0, 2)} ${national.slice(2, 7)} ${national.slice(7)}`
  if (national.length === 10) return `${national.slice(0, 2)} ${national.slice(2, 6)} ${national.slice(6)}`
  return national
}

/**
 * Shows a phone number as "+55 11 91234 5678" or "+55 11 3456 7890".
 * With a country (ISO 3166-1 alpha-2) the number is national unless it starts with "+";
 * without one it is taken as international (WhatsApp stores "5511912345678").
 * Anything it cannot read comes back as given.
 */
export const formatPhoneNumber = (number, countryIso = '') => {
  const raw = String(number ?? '').trim()
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 8) return raw

  let callingCode = ''
  let national = digits
  const country = countryIso && !raw.startsWith('+') ? countryCallingOptions.find((c) => c.value === countryIso) : null
  if (country?.calling_code) {
    callingCode = country.calling_code.replace(/\D/g, '')
    // A national number typed with its calling code in front.
    if (digits.startsWith(callingCode) && digits.length > 11) national = digits.slice(callingCode.length)
  } else {
    callingCode = CALLING_CODES.find((code) => digits.startsWith(code)) || ''
    if (!callingCode) return raw
    national = digits.slice(callingCode.length)
  }
  if (!national) return raw
  return `+${callingCode} ${callingCode === '55' ? groupBrazil(national) : national}`
}
