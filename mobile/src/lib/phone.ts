import { countries } from './countries.generated'
import { digitsOf } from './text'

export { countries }

/** Where a number is from until another country is said: ISO code. */
export const HOME_COUNTRY = 'BR'

/** flagOf is a country's flag, from its ISO code. */
export const flagOf = (iso: string) =>
  String.fromCodePoint(...[...iso].map((letter) => 0x1f1e6 - 65 + letter.charCodeAt(0)))

export const countryOf = (iso: string | null | undefined) =>
  countries.find((country) => country.iso === iso)

const CALLING_CODES = [...new Set(countries.map(({ code }) => digitsOf(code)))].sort(
  (a, b) => b.length - a.length
)

/** As WhatsApp writes them: "11 91234 5678" for mobiles and "11 3456 7890" for landlines. */
function groupBrazil(number: string) {
  if (number.length !== 10 && number.length !== 11) return number
  return `${number.slice(0, 2)} ${number.slice(2, -4)} ${number.slice(-4)}`
}

/**
 * formatPhone writes a number as "+55 11 91234 5678". With a country the number is national unless it
 * starts with "+"; without one it is taken as international. What it cannot read comes back as it is.
 */
export function formatPhone(number: string | null | undefined, iso?: string | null): string {
  const raw = (number ?? '').trim()
  const digits = digitsOf(raw)
  if (digits.length < 8) return raw
  const country = raw.startsWith('+') ? undefined : countryOf(iso)
  const code = country
    ? digitsOf(country.code)
    : (CALLING_CODES.find((known) => digits.startsWith(known)) ?? '')
  if (!code) return raw
  // A national number may have been typed with its calling code in front.
  const withCode = digits.startsWith(code) && (!country || digits.length > 11)
  const national = withCode ? digits.slice(code.length) : digits
  if (!national) return raw
  return `+${code} ${code === '55' ? groupBrazil(national) : national}`
}
