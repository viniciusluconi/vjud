import { z } from 'zod'
import { countryCallingOptions } from '../constants/countries.js'
import { timezoneCountries } from '../constants/timezoneCountries.js'

export const PHONE_COUNTRY_CODE_SUFFIX = '_country_code'
export const PHONE_NUMBER_MAX = 20
export const PHONE_COUNTRY_CODE_MAX = 10
export const DEFAULT_COUNTRY_CODE = 'US'

// Accepts a national number or a full E.164/formatted number (e.g. "+1 (555) 123-4567"); requires at least one digit.
const PHONE_NUMBER_REGEX = /^\+?[\d\s()-]*\d[\d\s()-]*$/

const VALID_COUNTRY_CODES = new Set(countryCallingOptions.map((c) => c.value))

export const countryCodeKey = (fieldKey) => `${fieldKey}${PHONE_COUNTRY_CODE_SUFFIX}`

export const defaultCountryCode = () => {
  return countryFromTimezone() || countryFromLanguage() || DEFAULT_COUNTRY_CODE
}

export const phoneNumberSchema = (t, required = false) => {
  let schema = z.string().max(PHONE_NUMBER_MAX, {
    message: t('globals.messages.maxLength', { max: PHONE_NUMBER_MAX })
  })
  if (required) {
    schema = schema.min(1, { message: t('globals.messages.required') })
  }
  return schema.refine((val) => !val || PHONE_NUMBER_REGEX.test(val), {
    message: t('validation.invalidPhone')
  })
}

export const countryCodeSchema = (t, required = false) => {
  let schema = z.string().max(PHONE_COUNTRY_CODE_MAX, {
    message: t('globals.messages.maxLength', { max: PHONE_COUNTRY_CODE_MAX })
  })
  if (required) {
    schema = schema.min(1, { message: t('globals.messages.required') })
  }
  return schema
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
